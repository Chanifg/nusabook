-- ============================================================================
-- Nusabook Production Sync Bundle (Idempotent, Dependency-Ordered)
-- Jalankan sekali di Supabase Cloud SQL Editor
-- ============================================================================

-- >>> BEGIN: supabase/migrations/20261222000004_customer_accounts_ordered.sql
-- =============================================================================
-- Ordered Migration for Customer Accounts (Safe on Fresh DB & Existing DB)
-- =============================================================================

ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'customer';

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_customer_id ON bookings(customer_id);

CREATE TABLE IF NOT EXISTS saved_passengers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  full_name VARCHAR(150) NOT NULL,
  id_card_number VARCHAR(30),
  gender VARCHAR(10) CHECK (gender IN ('MALE', 'FEMALE')),
  phone_number VARCHAR(25),
  emergency_contact VARCHAR(50),
  special_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_saved_passengers_customer_id ON saved_passengers(customer_id);

ALTER TABLE saved_passengers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers can view their own bookings" ON bookings;
CREATE POLICY "Customers can view their own bookings"
  ON bookings FOR SELECT
  USING (auth.uid() = customer_id);

DROP POLICY IF EXISTS "Customers can manage their saved passengers" ON saved_passengers;
CREATE POLICY "Customers can manage their saved passengers"
  ON saved_passengers FOR ALL
  USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);
-- <<< END: supabase/migrations/20261222000004_customer_accounts_ordered.sql

-- >>> BEGIN: supabase/migrations/20261222000001_manual_payment_verification.sql
-- ==============================================================================
-- Migration: 20261222000001_manual_payment_verification.sql
-- Purpose: Support early production manual QRIS/Bank transfer with 3-digit
--          unique code, payment proof upload, WAITING_VERIFICATION status
--          (protected from 20-min expiry cron), and Super Admin verification.
-- ==============================================================================

-- 1. Extend booking_status enum with WAITING_VERIFICATION
ALTER TYPE booking_status ADD VALUE IF NOT EXISTS 'WAITING_VERIFICATION';

-- 2. Add manual transfer & verification columns to bookings
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS unique_code INT DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS payable_amount NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS payment_proof_url TEXT,
  ADD COLUMN IF NOT EXISTS payment_proof_uploaded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_verified_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payment_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_rejection_reason TEXT;

-- Backfill payable_amount for existing bookings where NULL
UPDATE bookings
SET payable_amount = total_amount + COALESCE(unique_code, 0)
WHERE payable_amount IS NULL;

-- Index for fast Super Admin verification queue filtering
CREATE INDEX IF NOT EXISTS idx_bookings_payment_status ON bookings(payment_status);

-- 3. Ensure Supabase Storage bucket `payment-proofs` exists
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'payment-proofs',
  'payment-proofs',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Allow public read of uploaded proofs (for Super Admin preview & customer receipt)
DO $$ BEGIN
  CREATE POLICY "Public read payment proofs"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'payment-proofs');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
-- <<< END: supabase/migrations/20261222000001_manual_payment_verification.sql

-- >>> BEGIN: supabase/migrations/20261222000001_phase1_security_fixes.sql
-- =============================================================================
-- Migration: 20261222000001_phase1_security_fixes.sql
-- Purpose:
--   1. Remove permissive guest booking UPDATE policy to prevent IDOR / tampering
--      with payment_status or total_amount via client Supabase calls.
--   2. Mask plaintext id_card_number after pgcrypto encryption in trigger.
--   3. Add PAID_AFTER_EXPIRED to booking_status enum for safe webhook handling.
-- =============================================================================

-- 1. Extend booking_status enum for late settlement handling
ALTER TYPE booking_status ADD VALUE IF NOT EXISTS 'PAID_AFTER_EXPIRED';

-- 2. Lock down bookings UPDATE RLS policy (remove public guest update access)
--    Guest booking claims and payment status changes must run via verified server endpoints.
DROP POLICY IF EXISTS "Customers can claim or update their own bookings" ON bookings;

DROP POLICY IF EXISTS "Customers can read own bookings" ON bookings;
CREATE POLICY "Customers can read own bookings" ON bookings
  FOR SELECT
  TO authenticated
  USING (auth.uid() = customer_id);

-- 3. Harden encrypt_passenger_nik trigger so plaintext NIK is masked in id_card_number
CREATE OR REPLACE FUNCTION encrypt_passenger_nik()
RETURNS trigger AS $$
DECLARE
  v_clean TEXT;
BEGIN
  IF NEW.id_card_number IS NOT NULL AND NEW.id_card_number != '' AND POSITION('*' IN NEW.id_card_number) = 0 THEN
    v_clean := TRIM(NEW.id_card_number);
    NEW.id_card_encrypted := pgp_sym_encrypt(
      v_clean,
      coalesce(current_setting('app.settings.encryption_key', true), 'nusabook_pdp_default_secret_key_32b!')
    );
    IF LENGTH(v_clean) >= 8 THEN
      NEW.id_card_number := LEFT(v_clean, 4) || REPEAT('*', LENGTH(v_clean) - 8) || RIGHT(v_clean, 4);
    ELSE
      NEW.id_card_number := '********';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
-- <<< END: supabase/migrations/20261222000001_phase1_security_fixes.sql

-- >>> BEGIN: supabase/migrations/20261222000002_phase2_booking_concurrency.sql
-- Phase 2: Concurrency Locking, Past-Date Protection, Idempotency & Manual Booking Atomicity

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_idempotency_key
  ON bookings(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 1. Harden reserve_trip_quota to reject past departure dates and preserve pessimistic row locking
CREATE OR REPLACE FUNCTION reserve_trip_quota(
    p_schedule_id UUID,
    p_pax INT
) RETURNS BOOLEAN AS $$
DECLARE
    v_total_quota INT;
    v_reserved INT;
    v_booked INT;
    v_status schedule_status;
    v_departure_date DATE;
    v_today DATE := (NOW() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
    IF p_pax <= 0 THEN
        RETURN FALSE;
    END IF;

    SELECT total_quota, reserved_quota, booked_quota, status, departure_date
    INTO v_total_quota, v_reserved, v_booked, v_status, v_departure_date
    FROM trip_schedules
    WHERE id = p_schedule_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF v_status <> 'OPEN' THEN
        RETURN FALSE;
    END IF;

    IF v_departure_date < v_today THEN
        RETURN FALSE;
    END IF;

    IF (v_reserved + v_booked + p_pax) <= v_total_quota THEN
        UPDATE trip_schedules
        SET reserved_quota = reserved_quota + p_pax,
            status = CASE
                WHEN (v_reserved + v_booked + p_pax) >= v_total_quota THEN 'SOLD_OUT'::schedule_status
                ELSE status
            END,
            version = version + 1,
            updated_at = NOW()
        WHERE id = p_schedule_id;

        RETURN TRUE;
    ELSE
        RETURN FALSE;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Atomic quota reservation + confirmation for offline manual bookings
CREATE OR REPLACE FUNCTION reserve_and_confirm_manual_quota(
    p_schedule_id UUID,
    p_pax INT
) RETURNS BOOLEAN AS $$
DECLARE
    v_total_quota INT;
    v_reserved INT;
    v_booked INT;
    v_status schedule_status;
    v_departure_date DATE;
    v_today DATE := (NOW() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
    IF p_pax <= 0 THEN
        RETURN FALSE;
    END IF;

    SELECT total_quota, reserved_quota, booked_quota, status, departure_date
    INTO v_total_quota, v_reserved, v_booked, v_status, v_departure_date
    FROM trip_schedules
    WHERE id = p_schedule_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF v_status <> 'OPEN' OR v_departure_date < v_today THEN
        RETURN FALSE;
    END IF;

    IF (v_reserved + v_booked + p_pax) <= v_total_quota THEN
        UPDATE trip_schedules
        SET booked_quota = booked_quota + p_pax,
            status = CASE
                WHEN (v_reserved + v_booked + p_pax) >= v_total_quota THEN 'SOLD_OUT'::schedule_status
                ELSE status
            END,
            version = version + 1,
            updated_at = NOW()
        WHERE id = p_schedule_id;

        RETURN TRUE;
    ELSE
        RETURN FALSE;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
-- <<< END: supabase/migrations/20261222000002_phase2_booking_concurrency.sql

-- >>> BEGIN: supabase/migrations/20261222000002_platform_settings.sql
-- ==============================================================================
-- Migration: 20261222000002_platform_settings.sql
-- Purpose: Centralized single-row platform configuration managed from
--          Super Admin (/admin?tab=settings) + platform-assets storage bucket.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS platform_settings (
  id VARCHAR(32) PRIMARY KEY DEFAULT 'default',
  payment_mode VARCHAR(32) NOT NULL DEFAULT 'manual_transfer',
  qris_merchant_name VARCHAR(150) NOT NULL DEFAULT 'Nusabook Indonesia',
  qris_nmid VARCHAR(80) NOT NULL DEFAULT 'ID1026000012345',
  qris_image_url TEXT,
  bank_accounts JSONB NOT NULL DEFAULT '[{"id":"bank-primary","bankName":"BCA","accountNumber":"8820192831","accountName":"PT Nusabook Indonesia","isActive":true}]'::jsonb,
  unique_code_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  verification_sla_text TEXT NOT NULL DEFAULT 'Bukti transfer diverifikasi admin dalam 5-15 menit pada jam operasional 08.00-21.00 WIB.',
  platform_fee_percent NUMERIC(5, 2) NOT NULL DEFAULT 2.00,
  booking_ttl_minutes INT NOT NULL DEFAULT 20,
  min_payout_amount NUMERIC(12, 2) NOT NULL DEFAULT 50000.00,
  require_agent_verification BOOLEAN NOT NULL DEFAULT TRUE,
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_message TEXT NOT NULL DEFAULT 'Sistem sedang dalam pemeliharaan berkala. Silakan coba beberapa saat lagi.',
  support_whatsapp VARCHAR(30) DEFAULT '',
  support_email VARCHAR(150) DEFAULT '',
  admin_alert_whatsapp VARCHAR(30) DEFAULT '',
  admin_alert_email VARCHAR(150) DEFAULT '',
  updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed default single-row configuration
INSERT INTO platform_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

-- Enable RLS
ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Superadmin can manage platform settings"
  ON platform_settings FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid() AND profiles.role = 'superadmin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid() AND profiles.role = 'superadmin'
    )
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Public storage bucket for platform assets (QRIS image, etc.)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'platform-assets',
  'platform-assets',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DO $$ BEGIN
  CREATE POLICY "Public read platform assets"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'platform-assets');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
-- <<< END: supabase/migrations/20261222000002_platform_settings.sql

-- >>> BEGIN: supabase/migrations/20261222000003_atomic_payments_tickets_logs_softdelete.sql
-- =============================================================================
-- Phase 4 Migration: Atomic Transactions, Payments, E-Tickets, Audit Logs,
-- Precision Types, UNIQUE Constraints, ON DELETE RESTRICT & Soft Delete
-- =============================================================================

-- 1. Soft delete columns on tour_packages & trip_schedules
ALTER TABLE tour_packages
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE trip_schedules
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_tour_packages_deleted_at ON tour_packages(deleted_at) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_trip_schedules_deleted_at ON trip_schedules(deleted_at) WHERE deleted_at IS NULL;

-- 2. Unique order_code & payment_reference on bookings
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS order_code VARCHAR(30);

UPDATE bookings
SET order_code = booking_code
WHERE order_code IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_order_code_unique
  ON bookings(order_code)
  WHERE order_code IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_payment_reference_unique
  ON bookings(payment_reference)
  WHERE payment_reference IS NOT NULL AND payment_reference <> '';

-- 3. Protect historical transactions with ON DELETE RESTRICT on tour_packages & trip_schedules
DO $$
DECLARE
  fk_name TEXT;
BEGIN
  SELECT tc.constraint_name INTO fk_name
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
  WHERE tc.table_name = 'tour_packages' AND tc.constraint_type = 'FOREIGN KEY' AND kcu.column_name = 'agent_id'
  LIMIT 1;
  IF fk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE tour_packages DROP CONSTRAINT %I', fk_name);
    EXECUTE 'ALTER TABLE tour_packages ADD CONSTRAINT tour_packages_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES travel_agents(id) ON DELETE RESTRICT';
  END IF;

  fk_name := NULL;
  SELECT tc.constraint_name INTO fk_name
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
  WHERE tc.table_name = 'trip_schedules' AND tc.constraint_type = 'FOREIGN KEY' AND kcu.column_name = 'package_id'
  LIMIT 1;
  IF fk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE trip_schedules DROP CONSTRAINT %I', fk_name);
    EXECUTE 'ALTER TABLE trip_schedules ADD CONSTRAINT trip_schedules_package_id_fkey FOREIGN KEY (package_id) REFERENCES tour_packages(id) ON DELETE RESTRICT';
  END IF;
END $$;

-- 4. Precision integer/decimal columns enforcement (BIGINT / NUMERIC, never FLOAT)
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  order_code VARCHAR(30) NOT NULL,
  provider VARCHAR(30) NOT NULL,
  payment_method VARCHAR(50) NOT NULL,
  external_id VARCHAR(120) UNIQUE NOT NULL,
  payment_reference VARCHAR(120) UNIQUE,
  amount BIGINT NOT NULL CHECK (amount > 0),
  qris_url TEXT,
  checkout_url TEXT,
  instructions JSONB DEFAULT '[]'::JSONB,
  status VARCHAR(30) NOT NULL DEFAULT 'UNPAID'
    CHECK (status IN ('UNPAID', 'PAID', 'EXPIRED', 'FAILED', 'PAID_AFTER_EXPIRED', 'REFUNDED')),
  expires_at TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_payments_order_code ON payments(order_code);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);

-- 5. E-Tickets table with UNIQUE ticket_code
CREATE TABLE IF NOT EXISTS e_tickets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  booking_id UUID UNIQUE NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  ticket_code VARCHAR(40) UNIQUE NOT NULL,
  qr_payload TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CANCELLED', 'REFUNDED', 'USED')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_e_tickets_ticket_code ON e_tickets(ticket_code);

-- 6. Payment & Webhook Audit Logs table
CREATE TABLE IF NOT EXISTS payment_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
  order_code VARCHAR(30),
  reference_id VARCHAR(120),
  event_type VARCHAR(40) NOT NULL,
  provider VARCHAR(30),
  http_status INT,
  raw_payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  signature_valid BOOLEAN,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_logs_order_code ON payment_logs(order_code);
CREATE INDEX IF NOT EXISTS idx_payment_logs_reference_id ON payment_logs(reference_id);
CREATE INDEX IF NOT EXISTS idx_payment_logs_created_at ON payment_logs(created_at DESC);

-- 7. Enable RLS on new tables
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE e_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers and agents can view own payments" ON payments;
CREATE POLICY "Customers and agents can view own payments"
  ON payments FOR SELECT TO authenticated
  USING (
    booking_id IN (
      SELECT b.id FROM bookings b
      WHERE b.customer_id = auth.uid()
         OR b.agent_id IN (SELECT ta.id FROM travel_agents ta WHERE ta.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Customers and agents can view own e_tickets" ON e_tickets;
CREATE POLICY "Customers and agents can view own e_tickets"
  ON e_tickets FOR SELECT TO authenticated
  USING (
    booking_id IN (
      SELECT b.id FROM bookings b
      WHERE b.customer_id = auth.uid()
         OR b.agent_id IN (SELECT ta.id FROM travel_agents ta WHERE ta.owner_id = auth.uid())
    )
  );

-- 8. Atomic Booking + Quota Lock + Payment Invoice Creation (Single DB Transaction)
CREATE OR REPLACE FUNCTION create_booking_with_payment_atomic(
  p_booking_id UUID,
  p_booking_code VARCHAR,
  p_agent_id UUID,
  p_schedule_id UUID,
  p_customer_id UUID,
  p_customer_name VARCHAR,
  p_customer_email VARCHAR,
  p_customer_whatsapp VARCHAR,
  p_total_pax INT,
  p_price_per_pax BIGINT,
  p_total_amount BIGINT,
  p_platform_fee BIGINT,
  p_agent_payout_amount BIGINT,
  p_payment_provider VARCHAR,
  p_payment_method VARCHAR,
  p_external_id VARCHAR,
  p_payment_reference VARCHAR,
  p_qris_url TEXT,
  p_checkout_url TEXT,
  p_instructions JSONB,
  p_payment_expired_at TIMESTAMPTZ,
  p_idempotency_key TEXT,
  p_passengers JSONB,
  p_raw_request JSONB DEFAULT '{}'::JSONB,
  p_raw_response JSONB DEFAULT '{}'::JSONB
) RETURNS JSONB AS $$
DECLARE
  v_total_quota INT;
  v_reserved INT;
  v_booked INT;
  v_status schedule_status;
  v_departure_date DATE;
  v_sch_deleted TIMESTAMPTZ;
  v_pkg_deleted TIMESTAMPTZ;
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Jakarta')::date;
  v_passenger JSONB;
BEGIN
  IF p_total_pax IS NULL OR p_total_pax <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PAX', 'error', 'Jumlah peserta tidak valid.');
  END IF;

  -- Lock schedule row inside transaction
  SELECT ts.total_quota, ts.reserved_quota, ts.booked_quota, ts.status, ts.departure_date, ts.deleted_at, tp.deleted_at
  INTO v_total_quota, v_reserved, v_booked, v_status, v_departure_date, v_sch_deleted, v_pkg_deleted
  FROM trip_schedules ts
  JOIN tour_packages tp ON tp.id = ts.package_id
  WHERE ts.id = p_schedule_id
  FOR UPDATE OF ts;

  IF NOT FOUND OR v_sch_deleted IS NOT NULL OR v_pkg_deleted IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SCHEDULE_NOT_FOUND', 'error', 'Jadwal tidak ditemukan atau sudah dihapus.');
  END IF;

  IF v_status <> 'OPEN' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SCHEDULE_CLOSED', 'error', 'Maaf, kuota kursi untuk jadwal ini sudah habis atau ditutup.');
  END IF;

  IF v_departure_date < v_today THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PAST_DATE', 'error', 'Maaf, tanggal keberangkatan untuk jadwal ini sudah terlewat.');
  END IF;

  IF (v_reserved + v_booked + p_total_pax) > v_total_quota THEN
    RETURN jsonb_build_object('ok', false, 'code', 'QUOTA_FULL', 'error', 'Maaf, kuota kursi untuk jadwal ini sudah habis.');
  END IF;

  -- 1. Reserve quota
  UPDATE trip_schedules
  SET reserved_quota = reserved_quota + p_total_pax,
      status = CASE
        WHEN (v_reserved + v_booked + p_total_pax) >= v_total_quota THEN 'SOLD_OUT'::schedule_status
        ELSE status
      END,
      version = version + 1,
      updated_at = NOW()
  WHERE id = p_schedule_id;

  -- 2. Insert booking
  INSERT INTO bookings (
    id, booking_code, order_code, agent_id, schedule_id, customer_id,
    customer_name, customer_email, customer_whatsapp,
    total_pax, price_per_pax, total_amount, platform_fee, agent_payout_amount,
    payment_status, payment_method, payment_reference, payment_expired_at,
    idempotency_key, is_manual_entry
  ) VALUES (
    p_booking_id, p_booking_code, p_booking_code, p_agent_id, p_schedule_id, p_customer_id,
    p_customer_name, p_customer_email, p_customer_whatsapp,
    p_total_pax, p_price_per_pax, p_total_amount, p_platform_fee, p_agent_payout_amount,
    'UNPAID', p_payment_method, p_payment_reference, p_payment_expired_at,
    p_idempotency_key, FALSE
  );

  -- 3. Insert passengers
  IF p_passengers IS NOT NULL AND jsonb_typeof(p_passengers) = 'array' THEN
    FOR v_passenger IN SELECT * FROM jsonb_array_elements(p_passengers) LOOP
      INSERT INTO booking_passengers (
        id, booking_id, full_name, id_card_number, gender, phone_number, emergency_contact, special_notes
      ) VALUES (
        COALESCE((v_passenger->>'id')::uuid, uuid_generate_v4()),
        p_booking_id,
        COALESCE(v_passenger->>'full_name', v_passenger->>'fullName'),
        NULLIF(COALESCE(v_passenger->>'id_card_number', v_passenger->>'idCardNumber', ''), ''),
        NULLIF(COALESCE(v_passenger->>'gender', ''), ''),
        NULLIF(COALESCE(v_passenger->>'phone_number', v_passenger->>'phoneNumber', ''), ''),
        NULLIF(COALESCE(v_passenger->>'emergency_contact', v_passenger->>'emergencyContact', ''), ''),
        NULLIF(COALESCE(v_passenger->>'special_notes', v_passenger->>'specialNotes', ''), '')
      );
    END LOOP;
  END IF;

  -- 4. Insert initial UNPAID payment record
  INSERT INTO payments (
    booking_id, order_code, provider, payment_method, external_id, payment_reference,
    amount, qris_url, checkout_url, instructions, status, expires_at
  ) VALUES (
    p_booking_id, p_booking_code, p_payment_provider, p_payment_method, p_external_id, p_payment_reference,
    p_total_amount, p_qris_url, p_checkout_url, COALESCE(p_instructions, '[]'::JSONB), 'UNPAID', p_payment_expired_at
  );

  -- 5. Record invoice request & response audit logs
  INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, notes)
  VALUES
    (p_booking_id, p_booking_code, p_payment_reference, 'INVOICE_REQUEST', p_payment_provider, 201, COALESCE(p_raw_request, '{}'::JSONB), 'Booking & invoice created atomically'),
    (p_booking_id, p_booking_code, p_payment_reference, 'INVOICE_RESPONSE', p_payment_provider, 201, COALESCE(p_raw_response, '{}'::JSONB), 'Payment invoice stored');

  RETURN jsonb_build_object('ok', true, 'bookingId', p_booking_id, 'bookingCode', p_booking_code);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 9. Atomic QRIS Payment Settlement (payments -> bookings -> quota -> e_tickets -> payment_logs)
CREATE OR REPLACE FUNCTION settle_qris_payment_atomic(
  p_booking_code VARCHAR,
  p_reference_id VARCHAR,
  p_paid_amount BIGINT,
  p_provider VARCHAR DEFAULT 'tripay',
  p_raw_payload JSONB DEFAULT '{}'::JSONB,
  p_signature_valid BOOLEAN DEFAULT TRUE
) RETURNS JSONB AS $$
DECLARE
  v_booking bookings%ROWTYPE;
  v_ticket_code VARCHAR(40);
  v_now TIMESTAMPTZ := NOW();
BEGIN
  -- Lock booking row exclusively
  SELECT * INTO v_booking
  FROM bookings
  WHERE booking_code = p_booking_code
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO payment_logs (order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
    VALUES (p_booking_code, p_reference_id, 'WEBHOOK_INBOUND', p_provider, 404, COALESCE(p_raw_payload, '{}'::JSONB), p_signature_valid, 'Booking not found');
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'httpStatus', 404, 'error', 'Booking tidak ditemukan.');
  END IF;

  IF NOT p_signature_valid THEN
    INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
    VALUES (v_booking.id, p_booking_code, p_reference_id, 'WEBHOOK_INBOUND', p_provider, 401, COALESCE(p_raw_payload, '{}'::JSONB), FALSE, 'Invalid signature');
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_SIGNATURE', 'httpStatus', 401, 'error', 'Invalid cryptographic signature');
  END IF;

  -- Idempotency: already PAID
  IF v_booking.payment_status = 'PAID' THEN
    SELECT ticket_code INTO v_ticket_code FROM e_tickets WHERE booking_id = v_booking.id;
    INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
    VALUES (v_booking.id, p_booking_code, p_reference_id, 'WEBHOOK_INBOUND', p_provider, 200, COALESCE(p_raw_payload, '{}'::JSONB), TRUE, 'Duplicate PAID webhook ignored idempotently');
    RETURN jsonb_build_object('ok', true, 'alreadyProcessed', true, 'status', 'PAID', 'bookingCode', p_booking_code, 'ticketCode', v_ticket_code);
  END IF;

  -- Cross-validate amount
  IF p_paid_amount IS NULL OR p_paid_amount <= 0 OR p_paid_amount <> ROUND(v_booking.total_amount)::BIGINT THEN
    INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
    VALUES (v_booking.id, p_booking_code, p_reference_id, 'WEBHOOK_INBOUND', p_provider, 400, COALESCE(p_raw_payload, '{}'::JSONB), TRUE,
      format('Amount mismatch: expected %s got %s', ROUND(v_booking.total_amount)::BIGINT, COALESCE(p_paid_amount, 0)));
    RETURN jsonb_build_object('ok', false, 'code', 'AMOUNT_MISMATCH', 'httpStatus', 400, 'error', 'Nominal pembayaran tidak sesuai dengan tagihan pesanan.');
  END IF;

  -- Paid after expired -> flag for manual admin refund / review, do NOT deduct quota
  IF v_booking.payment_status IN ('EXPIRED', 'CANCELLED') THEN
    UPDATE bookings
    SET payment_status = 'PAID_AFTER_EXPIRED',
        payment_reference = COALESCE(NULLIF(p_reference_id, ''), payment_reference),
        paid_at = v_now,
        updated_at = v_now
    WHERE id = v_booking.id;

    UPDATE payments
    SET status = 'PAID_AFTER_EXPIRED',
        payment_reference = COALESCE(NULLIF(p_reference_id, ''), payment_reference),
        paid_at = v_now,
        updated_at = v_now
    WHERE booking_id = v_booking.id;

    INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
    VALUES (v_booking.id, p_booking_code, p_reference_id, 'SETTLEMENT', p_provider, 200, COALESCE(p_raw_payload, '{}'::JSONB), TRUE, 'Flagged PAID_AFTER_EXPIRED');

    RETURN jsonb_build_object('ok', true, 'requiresAdminRefund', true, 'status', 'PAID_AFTER_EXPIRED', 'bookingCode', p_booking_code);
  END IF;

  IF v_booking.payment_status <> 'UNPAID' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_STATE', 'httpStatus', 409, 'error', 'Status pesanan tidak dapat diproses: ' || v_booking.payment_status::TEXT);
  END IF;

  -- Lock schedule and move quota reserved -> booked
  PERFORM 1 FROM trip_schedules WHERE id = v_booking.schedule_id FOR UPDATE;

  UPDATE trip_schedules
  SET reserved_quota = GREATEST(0, reserved_quota - v_booking.total_pax),
      booked_quota = booked_quota + v_booking.total_pax,
      status = CASE
        WHEN (GREATEST(0, reserved_quota - v_booking.total_pax) + booked_quota + v_booking.total_pax) >= total_quota
          THEN 'SOLD_OUT'::schedule_status
        ELSE status
      END,
      version = version + 1,
      updated_at = v_now
  WHERE id = v_booking.schedule_id;

  -- Update payments -> PAID
  UPDATE payments
  SET status = 'PAID',
      payment_reference = COALESCE(NULLIF(p_reference_id, ''), payment_reference),
      paid_at = v_now,
      updated_at = v_now
  WHERE booking_id = v_booking.id;

  -- Update bookings -> PAID
  UPDATE bookings
  SET payment_status = 'PAID',
      payment_reference = COALESCE(NULLIF(p_reference_id, ''), payment_reference),
      paid_at = v_now,
      updated_at = v_now
  WHERE id = v_booking.id;

  -- Generate unique E-Ticket
  v_ticket_code := 'ETK-' || TO_CHAR(v_now, 'YYYYMMDD') || '-' || UPPER(SUBSTRING(REPLACE(uuid_generate_v4()::TEXT, '-', ''), 1, 8));
  INSERT INTO e_tickets (booking_id, ticket_code, qr_payload, status, issued_at)
  VALUES (v_booking.id, v_ticket_code, p_booking_code || '|' || v_ticket_code, 'ACTIVE', v_now)
  ON CONFLICT (booking_id) DO NOTHING;

  SELECT ticket_code INTO v_ticket_code FROM e_tickets WHERE booking_id = v_booking.id;

  -- Audit log
  INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
  VALUES (v_booking.id, p_booking_code, p_reference_id, 'SETTLEMENT', p_provider, 200, COALESCE(p_raw_payload, '{}'::JSONB), TRUE, 'Settled atomically, ticket ' || v_ticket_code);

  RETURN jsonb_build_object(
    'ok', true,
    'status', 'PAID',
    'bookingCode', p_booking_code,
    'ticketCode', v_ticket_code,
    'alreadyProcessed', false
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 10. Atomic Booking Expiration & Quota Release
CREATE OR REPLACE FUNCTION expire_booking_atomic(
  p_booking_code VARCHAR,
  p_provider VARCHAR DEFAULT 'system',
  p_raw_payload JSONB DEFAULT '{}'::JSONB
) RETURNS JSONB AS $$
DECLARE
  v_booking bookings%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  SELECT * INTO v_booking
  FROM bookings
  WHERE booking_code = p_booking_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'expired', false, 'error', 'Booking not found');
  END IF;

  IF v_booking.payment_status <> 'UNPAID' THEN
    RETURN jsonb_build_object('ok', true, 'expired', false, 'status', v_booking.payment_status::TEXT);
  END IF;

  -- Lock schedule and release reserved quota
  PERFORM 1 FROM trip_schedules WHERE id = v_booking.schedule_id FOR UPDATE;

  UPDATE trip_schedules
  SET reserved_quota = GREATEST(0, reserved_quota - v_booking.total_pax),
      status = CASE
        WHEN status = 'SOLD_OUT' AND (GREATEST(0, reserved_quota - v_booking.total_pax) + booked_quota) < total_quota
          THEN 'OPEN'::schedule_status
        ELSE status
      END,
      version = version + 1,
      updated_at = v_now
  WHERE id = v_booking.schedule_id;

  UPDATE payments
  SET status = 'EXPIRED',
      updated_at = v_now
  WHERE booking_id = v_booking.id AND status = 'UNPAID';

  UPDATE bookings
  SET payment_status = 'EXPIRED',
      updated_at = v_now
  WHERE id = v_booking.id;

  INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, notes)
  VALUES (v_booking.id, p_booking_code, v_booking.payment_reference, 'EXPIRE', p_provider, 200, COALESCE(p_raw_payload, '{}'::JSONB), 'Expired and quota released atomically');

  RETURN jsonb_build_object('ok', true, 'expired', true, 'bookingCode', p_booking_code, 'status', 'EXPIRED');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
-- <<< END: supabase/migrations/20261222000003_atomic_payments_tickets_logs_softdelete.sql

-- >>> BEGIN: supabase/migrations/20261222000004_mitra_profile_assets_and_policy.sql
-- ============================================================================
-- Migration: 20261222000004_mitra_profile_assets_and_policy.sql
-- Purpose:
--   1. Add cancellation_policy column on travel_agents so partners can persist
--      their default cancellation & refund policy from /dashboard/profile.
--   2. Create public storage bucket 'agent-assets' for partner logo & banner
--      uploads with authenticated write policies.
-- ============================================================================

ALTER TABLE public.travel_agents
  ADD COLUMN IF NOT EXISTS cancellation_policy TEXT;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'agent-assets',
  'agent-assets',
  true,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Public read agent-assets'
  ) THEN
    CREATE POLICY "Public read agent-assets"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'agent-assets');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Authenticated upload agent-assets'
  ) THEN
    CREATE POLICY "Authenticated upload agent-assets"
      ON storage.objects FOR INSERT
      TO authenticated
      WITH CHECK (bucket_id = 'agent-assets');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Authenticated update agent-assets'
  ) THEN
    CREATE POLICY "Authenticated update agent-assets"
      ON storage.objects FOR UPDATE
      TO authenticated
      USING (bucket_id = 'agent-assets');
  END IF;
END $$;
-- <<< END: supabase/migrations/20261222000004_mitra_profile_assets_and_policy.sql

-- >>> BEGIN: supabase/migrations/20261222000005_fase1_rls_rpc_hardening.sql
-- =============================================================================
-- Fase 1 Security & Atomicity Hardening
-- 1. Remove permissive public INSERT RLS on bookings & booking_passengers
-- 2. Enforce soft-delete filtering on public SELECT policies
-- 3. Restrict SECURITY DEFINER transactional RPCs strictly to service_role
-- 4. Add single-transaction RPCs for manual bookings & admin flagged resolution
-- =============================================================================

-- 1. Drop overly permissive public INSERT policies (bookings must go via server API)
DROP POLICY IF EXISTS "Public guest booking insertion" ON bookings;
DROP POLICY IF EXISTS "Public guest passenger insertion" ON booking_passengers;

-- 2. Filter soft-deleted packages & schedules at RLS level
DROP POLICY IF EXISTS "Public can view published tour packages" ON tour_packages;
CREATE POLICY "Public can view published tour packages"
  ON tour_packages FOR SELECT
  USING (is_published = TRUE AND deleted_at IS NULL);

DROP POLICY IF EXISTS "Public can view open trip schedules" ON trip_schedules;
CREATE POLICY "Public can view open trip schedules"
  ON trip_schedules FOR SELECT
  USING (deleted_at IS NULL);

-- 3. Atomic Manual / Walk-in Booking RPC (quota confirm + booking + passengers + payment + e_ticket + log)
CREATE OR REPLACE FUNCTION create_manual_booking_atomic(
  p_booking_id UUID,
  p_booking_code VARCHAR,
  p_agent_id UUID,
  p_schedule_id UUID,
  p_customer_name VARCHAR,
  p_customer_email VARCHAR,
  p_customer_whatsapp VARCHAR,
  p_total_pax INT,
  p_price_per_pax BIGINT,
  p_total_amount BIGINT,
  p_platform_fee BIGINT,
  p_agent_payout_amount BIGINT,
  p_payment_method VARCHAR,
  p_passengers JSONB DEFAULT '[]'::JSONB,
  p_raw_payload JSONB DEFAULT '{}'::JSONB
) RETURNS JSONB AS $$
DECLARE
  v_total_quota INT;
  v_reserved INT;
  v_booked INT;
  v_status schedule_status;
  v_departure_date DATE;
  v_sch_deleted TIMESTAMPTZ;
  v_pkg_deleted TIMESTAMPTZ;
  v_pkg_agent_id UUID;
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Jakarta')::date;
  v_now TIMESTAMPTZ := NOW();
  v_ticket_code VARCHAR(40);
  v_passenger JSONB;
BEGIN
  IF p_total_pax IS NULL OR p_total_pax <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PAX', 'error', 'Jumlah peserta tidak valid.');
  END IF;

  SELECT ts.total_quota, ts.reserved_quota, ts.booked_quota, ts.status, ts.departure_date,
         ts.deleted_at, tp.deleted_at, tp.agent_id
  INTO v_total_quota, v_reserved, v_booked, v_status, v_departure_date,
       v_sch_deleted, v_pkg_deleted, v_pkg_agent_id
  FROM trip_schedules ts
  JOIN tour_packages tp ON tp.id = ts.package_id
  WHERE ts.id = p_schedule_id
  FOR UPDATE OF ts;

  IF NOT FOUND OR v_sch_deleted IS NOT NULL OR v_pkg_deleted IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SCHEDULE_NOT_FOUND', 'error', 'Jadwal keberangkatan tidak ditemukan.');
  END IF;

  IF v_pkg_agent_id <> p_agent_id THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FORBIDDEN_AGENT', 'error', 'Jadwal bukan milik agen terkait.');
  END IF;

  IF v_status <> 'OPEN' OR v_departure_date < v_today THEN
    RETURN jsonb_build_object('ok', false, 'code', 'SCHEDULE_CLOSED', 'error', 'Jadwal sudah ditutup atau tanggal keberangkatan telah terlewat.');
  END IF;

  IF (v_reserved + v_booked + p_total_pax) > v_total_quota THEN
    RETURN jsonb_build_object('ok', false, 'code', 'QUOTA_FULL', 'error', 'Kuota tidak mencukupi untuk jumlah pax yang dipilih.');
  END IF;

  UPDATE trip_schedules
  SET booked_quota = booked_quota + p_total_pax,
      status = CASE
        WHEN (v_reserved + v_booked + p_total_pax) >= v_total_quota THEN 'SOLD_OUT'::schedule_status
        ELSE status
      END,
      version = version + 1,
      updated_at = v_now
  WHERE id = p_schedule_id;

  INSERT INTO bookings (
    id, booking_code, order_code, agent_id, schedule_id,
    customer_name, customer_email, customer_whatsapp,
    total_pax, price_per_pax, total_amount, platform_fee, agent_payout_amount,
    payment_status, payment_method, payment_reference, payment_expired_at,
    paid_at, is_manual_entry
  ) VALUES (
    p_booking_id, p_booking_code, p_booking_code, p_agent_id, p_schedule_id,
    p_customer_name, COALESCE(NULLIF(p_customer_email, ''), 'manual@nusabook.id'), COALESCE(NULLIF(p_customer_whatsapp, ''), '-'),
    p_total_pax, p_price_per_pax, p_total_amount, p_platform_fee, p_agent_payout_amount,
    'PAID', COALESCE(NULLIF(p_payment_method, ''), 'CASH'), p_booking_code, v_now,
    v_now, TRUE
  );

  IF p_passengers IS NOT NULL AND jsonb_typeof(p_passengers) = 'array' THEN
    FOR v_passenger IN SELECT * FROM jsonb_array_elements(p_passengers) LOOP
      INSERT INTO booking_passengers (
        id, booking_id, full_name, id_card_number, gender, phone_number, special_notes, is_checked_in
      ) VALUES (
        COALESCE((v_passenger->>'id')::uuid, uuid_generate_v4()),
        p_booking_id,
        COALESCE(v_passenger->>'full_name', v_passenger->>'fullName'),
        NULLIF(COALESCE(v_passenger->>'id_card_number', v_passenger->>'idCardNumber', ''), ''),
        NULLIF(COALESCE(v_passenger->>'gender', ''), ''),
        NULLIF(COALESCE(v_passenger->>'phone_number', v_passenger->>'phoneNumber', ''), ''),
        NULLIF(COALESCE(v_passenger->>'special_notes', v_passenger->>'specialNotes', ''), ''),
        FALSE
      );
    END LOOP;
  END IF;

  INSERT INTO payments (
    booking_id, order_code, provider, payment_method, external_id, payment_reference,
    amount, status, expires_at, paid_at
  ) VALUES (
    p_booking_id, p_booking_code, 'manual_agent', COALESCE(NULLIF(p_payment_method, ''), 'CASH'),
    p_booking_code, p_booking_code, p_total_amount, 'PAID', v_now, v_now
  );

  v_ticket_code := 'ETK-' || TO_CHAR(v_now, 'YYYYMMDD') || '-' || UPPER(SUBSTRING(REPLACE(p_booking_id::TEXT, '-', ''), 1, 8));
  INSERT INTO e_tickets (booking_id, ticket_code, qr_payload, status, issued_at)
  VALUES (p_booking_id, v_ticket_code, p_booking_code || '|' || v_ticket_code, 'ACTIVE', v_now);

  INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
  VALUES (p_booking_id, p_booking_code, p_booking_code, 'SETTLEMENT', 'manual_agent', 201, COALESCE(p_raw_payload, '{}'::JSONB), TRUE, 'Manual walk-in booking persisted atomically');

  RETURN jsonb_build_object(
    'ok', true,
    'id', p_booking_id,
    'bookingCode', p_booking_code,
    'ticketCode', v_ticket_code,
    'totalAmount', p_total_amount
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 4. Atomic Super Admin Resolution RPC for PAID_AFTER_EXPIRED
CREATE OR REPLACE FUNCTION resolve_flagged_booking_atomic(
  p_booking_code VARCHAR,
  p_action VARCHAR,
  p_admin_id UUID
) RETURNS JSONB AS $$
DECLARE
  v_booking bookings%ROWTYPE;
  v_total_quota INT;
  v_reserved INT;
  v_booked INT;
  v_status schedule_status;
  v_departure_date DATE;
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Jakarta')::date;
  v_now TIMESTAMPTZ := NOW();
  v_ticket_code VARCHAR(40);
BEGIN
  SELECT * INTO v_booking
  FROM bookings
  WHERE booking_code = p_booking_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 404, 'error', 'Pesanan tidak ditemukan.');
  END IF;

  IF v_booking.payment_status <> 'PAID_AFTER_EXPIRED' THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 409, 'error', 'Pesanan bukan berstatus PAID_AFTER_EXPIRED.');
  END IF;

  IF UPPER(p_action) = 'REFUND' THEN
    UPDATE bookings
    SET payment_status = 'REFUNDED', updated_at = v_now
    WHERE id = v_booking.id;

    UPDATE payments
    SET status = 'REFUNDED', updated_at = v_now
    WHERE booking_id = v_booking.id;

    INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
    VALUES (
      v_booking.id, p_booking_code, v_booking.payment_reference, 'ADMIN_REFUND', 'superadmin', 200,
      jsonb_build_object('action', 'REFUND', 'adminId', p_admin_id), TRUE,
      'Admin resolved PAID_AFTER_EXPIRED as REFUNDED'
    );

    RETURN jsonb_build_object('ok', true, 'status', 'REFUNDED', 'bookingCode', p_booking_code);
  END IF;

  IF UPPER(p_action) <> 'CONFIRM_MANUAL' THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 400, 'error', 'Aksi tidak valid.');
  END IF;

  SELECT total_quota, reserved_quota, booked_quota, status, departure_date
  INTO v_total_quota, v_reserved, v_booked, v_status, v_departure_date
  FROM trip_schedules
  WHERE id = v_booking.schedule_id
  FOR UPDATE;

  IF NOT FOUND OR v_status <> 'OPEN' OR v_departure_date < v_today OR (v_reserved + v_booked + v_booking.total_pax) > v_total_quota THEN
    RETURN jsonb_build_object(
      'ok', false,
      'httpStatus', 409,
      'error', 'Kuota kursi tersisa tidak mencukupi atau jadwal sudah tutup/lewat. Silakan proses refund penuh.'
    );
  END IF;

  UPDATE trip_schedules
  SET booked_quota = booked_quota + v_booking.total_pax,
      status = CASE
        WHEN (v_reserved + v_booked + v_booking.total_pax) >= total_quota THEN 'SOLD_OUT'::schedule_status
        ELSE status
      END,
      version = version + 1,
      updated_at = v_now
  WHERE id = v_booking.schedule_id;

  UPDATE bookings
  SET payment_status = 'PAID', updated_at = v_now
  WHERE id = v_booking.id;

  UPDATE payments
  SET status = 'PAID', updated_at = v_now
  WHERE booking_id = v_booking.id;

  v_ticket_code := 'ETK-' || TO_CHAR(v_now, 'YYYYMMDD') || '-' || UPPER(SUBSTRING(REPLACE(v_booking.id::TEXT, '-', ''), 1, 8));
  INSERT INTO e_tickets (booking_id, ticket_code, qr_payload, status, issued_at)
  VALUES (v_booking.id, v_ticket_code, p_booking_code || '|' || v_ticket_code, 'ACTIVE', v_now)
  ON CONFLICT (booking_id) DO NOTHING;

  SELECT ticket_code INTO v_ticket_code FROM e_tickets WHERE booking_id = v_booking.id;

  INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
  VALUES (
    v_booking.id, p_booking_code, v_booking.payment_reference, 'ADMIN_CONFIRM_MANUAL', 'superadmin', 200,
    jsonb_build_object('action', 'CONFIRM_MANUAL', 'adminId', p_admin_id, 'ticketCode', v_ticket_code), TRUE,
    'Admin confirmed PAID_AFTER_EXPIRED manually -> PAID'
  );

  RETURN jsonb_build_object('ok', true, 'status', 'PAID', 'bookingCode', p_booking_code, 'ticketCode', v_ticket_code);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Restrict EXECUTE on all SECURITY DEFINER transactional RPCs strictly to service_role
DO $$
DECLARE
  fn_sig TEXT;
  fn_list TEXT[] := ARRAY[
    'reserve_trip_quota(uuid, integer)',
    'release_trip_quota(uuid, integer)',
    'confirm_trip_quota(uuid, integer)',
    'reserve_and_confirm_manual_quota(uuid, integer)',
    'create_booking_with_payment_atomic(uuid, character varying, uuid, uuid, uuid, character varying, character varying, character varying, integer, bigint, bigint, bigint, bigint, character varying, character varying, character varying, character varying, text, text, jsonb, timestamp with time zone, text, jsonb, jsonb, jsonb)',
    'settle_qris_payment_atomic(character varying, character varying, bigint, character varying, jsonb, boolean)',
    'expire_booking_atomic(character varying, character varying, jsonb)',
    'create_manual_booking_atomic(uuid, character varying, uuid, uuid, character varying, character varying, character varying, integer, bigint, bigint, bigint, bigint, character varying, jsonb, jsonb)',
    'resolve_flagged_booking_atomic(character varying, character varying, uuid)'
  ];
BEGIN
  FOREACH fn_sig IN ARRAY fn_list LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn_sig);
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn_sig);
      END IF;
    END IF;
  END LOOP;
END $$;
-- <<< END: supabase/migrations/20261222000005_fase1_rls_rpc_hardening.sql

-- >>> BEGIN: supabase/migrations/20261222000006_fase2_cancel_and_admin_ops.sql
-- =============================================================================
-- Fase 2 Migration: Atomic Booking Cancellation & Admin Order Cancel/Refund RPCs
-- =============================================================================

-- 1. User Cancellation of UNPAID Booking (releases reserved_quota atomically)
CREATE OR REPLACE FUNCTION cancel_booking_atomic(
  p_booking_code VARCHAR,
  p_reason TEXT DEFAULT 'USER_CANCEL'
) RETURNS JSONB AS $$
DECLARE
  v_booking bookings%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  SELECT * INTO v_booking
  FROM bookings
  WHERE booking_code = p_booking_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 404, 'error', 'Pesanan tidak ditemukan.');
  END IF;

  IF v_booking.payment_status = 'CANCELLED' OR v_booking.payment_status = 'EXPIRED' THEN
    RETURN jsonb_build_object('ok', true, 'alreadyCancelled', true, 'status', v_booking.payment_status::TEXT, 'bookingCode', p_booking_code);
  END IF;

  IF v_booking.payment_status <> 'UNPAID' THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 409, 'error', 'Pesanan yang sudah dibayar tidak dapat dibatalkan langsung oleh pengguna.');
  END IF;

  PERFORM 1 FROM trip_schedules WHERE id = v_booking.schedule_id FOR UPDATE;

  UPDATE trip_schedules
  SET reserved_quota = GREATEST(0, reserved_quota - v_booking.total_pax),
      status = CASE
        WHEN status = 'SOLD_OUT' AND (GREATEST(0, reserved_quota - v_booking.total_pax) + booked_quota) < total_quota
          THEN 'OPEN'::schedule_status
        ELSE status
      END,
      version = version + 1,
      updated_at = v_now
  WHERE id = v_booking.schedule_id;

  UPDATE payments
  SET status = 'FAILED',
      updated_at = v_now
  WHERE booking_id = v_booking.id AND status = 'UNPAID';

  UPDATE bookings
  SET payment_status = 'CANCELLED',
      updated_at = v_now
  WHERE id = v_booking.id;

  INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
  VALUES (
    v_booking.id, p_booking_code, v_booking.payment_reference, 'USER_CANCEL', 'customer', 200,
    jsonb_build_object('reason', p_reason, 'bookingCode', p_booking_code), TRUE,
    'UNPAID booking cancelled and reserved quota released atomically'
  );

  RETURN jsonb_build_object('ok', true, 'status', 'CANCELLED', 'bookingCode', p_booking_code);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Super Admin Order Cancel / Refund (handles UNPAID, PAID_AFTER_EXPIRED, and PAID)
CREATE OR REPLACE FUNCTION admin_cancel_booking_atomic(
  p_booking_code VARCHAR,
  p_admin_id UUID,
  p_reason TEXT DEFAULT 'ADMIN_CANCEL'
) RETURNS JSONB AS $$
DECLARE
  v_booking bookings%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_next_status booking_status;
BEGIN
  SELECT * INTO v_booking
  FROM bookings
  WHERE booking_code = p_booking_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 404, 'error', 'Pesanan tidak ditemukan.');
  END IF;

  IF v_booking.payment_status IN ('CANCELLED', 'REFUNDED') THEN
    RETURN jsonb_build_object('ok', true, 'alreadyFinal', true, 'status', v_booking.payment_status::TEXT, 'bookingCode', p_booking_code);
  END IF;

  IF v_booking.payment_status = 'UNPAID' THEN
    PERFORM 1 FROM trip_schedules WHERE id = v_booking.schedule_id FOR UPDATE;

    UPDATE trip_schedules
    SET reserved_quota = GREATEST(0, reserved_quota - v_booking.total_pax),
        status = CASE
          WHEN status = 'SOLD_OUT' AND (GREATEST(0, reserved_quota - v_booking.total_pax) + booked_quota) < total_quota
            THEN 'OPEN'::schedule_status
          ELSE status
        END,
        version = version + 1,
        updated_at = v_now
    WHERE id = v_booking.schedule_id;

    v_next_status := 'CANCELLED';

    UPDATE payments
    SET status = 'FAILED', updated_at = v_now
    WHERE booking_id = v_booking.id;

  ELSIF v_booking.payment_status = 'PAID' THEN
    PERFORM 1 FROM trip_schedules WHERE id = v_booking.schedule_id FOR UPDATE;

    UPDATE trip_schedules
    SET booked_quota = GREATEST(0, booked_quota - v_booking.total_pax),
        status = CASE
          WHEN status = 'SOLD_OUT' AND (reserved_quota + GREATEST(0, booked_quota - v_booking.total_pax)) < total_quota
            THEN 'OPEN'::schedule_status
          ELSE status
        END,
        version = version + 1,
        updated_at = v_now
    WHERE id = v_booking.schedule_id;

    v_next_status := 'REFUNDED';

    UPDATE payments
    SET status = 'REFUNDED', updated_at = v_now
    WHERE booking_id = v_booking.id;

    UPDATE e_tickets
    SET status = 'REFUNDED'
    WHERE booking_id = v_booking.id;

  ELSIF v_booking.payment_status = 'PAID_AFTER_EXPIRED' THEN
    v_next_status := 'REFUNDED';

    UPDATE payments
    SET status = 'REFUNDED', updated_at = v_now
    WHERE booking_id = v_booking.id;

  ELSE
    -- EXPIRED -> CANCELLED (quota already released)
    v_next_status := 'CANCELLED';
  END IF;

  UPDATE bookings
  SET payment_status = v_next_status,
      updated_at = v_now
  WHERE id = v_booking.id;

  INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
  VALUES (
    v_booking.id, p_booking_code, v_booking.payment_reference, 'ADMIN_CANCEL_REFUND', 'superadmin', 200,
    jsonb_build_object('adminId', p_admin_id, 'reason', p_reason, 'previousStatus', v_booking.payment_status::TEXT, 'nextStatus', v_next_status::TEXT),
    TRUE,
    format('Admin transition %s -> %s (%s)', v_booking.payment_status::TEXT, v_next_status::TEXT, p_reason)
  );

  RETURN jsonb_build_object('ok', true, 'status', v_next_status::TEXT, 'bookingCode', p_booking_code);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Restrict EXECUTE strictly to service_role
DO $$
DECLARE
  fn_sig TEXT;
  fn_list TEXT[] := ARRAY[
    'cancel_booking_atomic(character varying, text)',
    'admin_cancel_booking_atomic(character varying, uuid, text)'
  ];
BEGIN
  FOREACH fn_sig IN ARRAY fn_list LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn_sig);
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn_sig);
      END IF;
    END IF;
  END LOOP;
END $$;
-- <<< END: supabase/migrations/20261222000006_fase2_cancel_and_admin_ops.sql

-- >>> BEGIN: supabase/migrations/20261222000007_reviews_faqs_and_gallery.sql
-- =============================================================================
-- Reviews & FAQs Migration (Dynamic Storefront Content, Zero Frontend Hardcode)
-- =============================================================================

CREATE TABLE IF NOT EXISTS trip_reviews (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    package_id UUID NOT NULL REFERENCES tour_packages(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    reviewer_name VARCHAR(150) NOT NULL,
    reviewer_city VARCHAR(100),
    rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    travel_date DATE,
    is_verified BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_reviews_package ON trip_reviews(package_id);

CREATE TABLE IF NOT EXISTS trip_faqs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    package_id UUID REFERENCES tour_packages(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_faqs_package_order ON trip_faqs(package_id, sort_order);

ALTER TABLE trip_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_faqs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view verified trip reviews" ON trip_reviews;
CREATE POLICY "Public can view verified trip reviews"
  ON trip_reviews FOR SELECT
  USING (is_verified = TRUE);

DROP POLICY IF EXISTS "Customers can post reviews for own bookings" ON trip_reviews;
CREATE POLICY "Customers can post reviews for own bookings"
  ON trip_reviews FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = customer_id);

DROP POLICY IF EXISTS "Public can view active trip FAQs" ON trip_faqs;
CREATE POLICY "Public can view active trip FAQs"
  ON trip_faqs FOR SELECT
  USING (is_active = TRUE);
-- <<< END: supabase/migrations/20261222000007_reviews_faqs_and_gallery.sql

-- >>> BEGIN: supabase/migrations/20261222000008_super_admin_activity_and_verification.sql
-- =============================================================================
-- Migration: Super Admin Role, User Verification & Non-Blocking Activity Logs
-- Additive & idempotent (safe alongside existing 'superadmin' role & RLS)
-- =============================================================================

-- 1. Add 'super_admin' value to user_role enum safely (keeps 'superadmin' intact)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'super_admin';
  END IF;
END $$;

-- 2. Add account verification tracking columns on profiles
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS verification_status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),
  ADD COLUMN IF NOT EXISTS verification_notes TEXT,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES profiles(id) ON DELETE SET NULL;

-- Backfill existing verified travel agents & admins as VERIFIED
UPDATE profiles
SET verification_status = 'VERIFIED',
    verified_at = COALESCE(verified_at, created_at)
WHERE verification_status = 'PENDING'
  AND (
    role::text IN ('superadmin', 'super_admin')
    OR id IN (SELECT owner_id FROM travel_agents WHERE is_verified = TRUE)
  );

-- 3. SECURITY DEFINER helper to check super_admin without RLS recursion
CREATE OR REPLACE FUNCTION public.is_super_admin(check_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = check_user_id
      AND p.role::text IN ('superadmin', 'super_admin')
  );
$$;

REVOKE ALL ON FUNCTION public.is_super_admin(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_super_admin(UUID) TO authenticated, service_role;

-- 4. Lightweight read-only monitoring table: user_activity_logs
CREATE TABLE IF NOT EXISTS user_activity_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  user_email VARCHAR(160),
  action VARCHAR(40) NOT NULL,
  description TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_activity_logs_user_id ON user_activity_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_user_activity_logs_action ON user_activity_logs(action);
CREATE INDEX IF NOT EXISTS idx_user_activity_logs_created_at ON user_activity_logs(created_at DESC);

ALTER TABLE user_activity_logs ENABLE ROW LEVEL SECURITY;

-- Strict read-only policy for super_admin / superadmin via SECURITY DEFINER helper (no recursion)
DROP POLICY IF EXISTS "Super admin can read all activity logs" ON user_activity_logs;
CREATE POLICY "Super admin can read all activity logs"
  ON user_activity_logs FOR SELECT TO authenticated
  USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Users can insert own activity logs" ON user_activity_logs;
CREATE POLICY "Users can insert own activity logs"
  ON user_activity_logs FOR INSERT TO authenticated
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());
-- <<< END: supabase/migrations/20261222000008_super_admin_activity_and_verification.sql

-- >>> BEGIN: supabase/migrations/20261222000009_super_admin_rls_and_self_guard.sql
-- =============================================================================
-- Migration: Complete Non-Recursive RLS Policies for Super Admin & Profiles
-- Safe, additive, idempotent (uses SECURITY DEFINER helper public.is_super_admin)
-- =============================================================================

-- Ensure SECURITY DEFINER helper exists
CREATE OR REPLACE FUNCTION public.is_super_admin(check_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = check_user_id
      AND p.role::text IN ('superadmin', 'super_admin')
  );
$$;

REVOKE ALL ON FUNCTION public.is_super_admin(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_super_admin(UUID) TO authenticated, service_role;

-- 1. Profiles: allow newly signed-up user to create their own non-privileged profile
DROP POLICY IF EXISTS "Users can insert their own profile" ON profiles;
CREATE POLICY "Users can insert their own profile"
  ON profiles FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = id
    AND role::text IN ('customer', 'agent_owner')
  );

-- Allow Super Admin to read all profiles (non-recursive)
DROP POLICY IF EXISTS "Super admin can read all profiles" ON profiles;
CREATE POLICY "Super admin can read all profiles"
  ON profiles FOR SELECT TO authenticated
  USING (public.is_super_admin(auth.uid()));

-- Allow Super Admin to verify/reject other accounts (never self-reject/demote)
DROP POLICY IF EXISTS "Super admin can update user verification" ON profiles;
CREATE POLICY "Super admin can update user verification"
  ON profiles FOR UPDATE TO authenticated
  USING (public.is_super_admin(auth.uid()) AND id <> auth.uid())
  WITH CHECK (public.is_super_admin(auth.uid()) AND id <> auth.uid());

-- 2. Travel Agents: Super Admin full read & KYC verification update
DROP POLICY IF EXISTS "Super admin can read all travel agents" ON travel_agents;
CREATE POLICY "Super admin can read all travel agents"
  ON travel_agents FOR SELECT TO authenticated
  USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Super admin can verify travel agents" ON travel_agents;
CREATE POLICY "Super admin can verify travel agents"
  ON travel_agents FOR UPDATE TO authenticated
  USING (public.is_super_admin(auth.uid()))
  WITH CHECK (public.is_super_admin(auth.uid()));

-- 3. Bookings, Payments & Passengers: Super Admin read-only visibility
DROP POLICY IF EXISTS "Super admin can read all bookings" ON bookings;
CREATE POLICY "Super admin can read all bookings"
  ON bookings FOR SELECT TO authenticated
  USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Super admin can read all booking passengers" ON booking_passengers;
CREATE POLICY "Super admin can read all booking passengers"
  ON booking_passengers FOR SELECT TO authenticated
  USING (public.is_super_admin(auth.uid()));

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'payments') THEN
    DROP POLICY IF EXISTS "Super admin can read all payments" ON payments;
    CREATE POLICY "Super admin can read all payments"
      ON payments FOR SELECT TO authenticated
      USING (public.is_super_admin(auth.uid()));
  END IF;
END $$;

-- 4. Agent Payouts: Super Admin read & payout approval
DROP POLICY IF EXISTS "Super admin can read all agent payouts" ON agent_payouts;
CREATE POLICY "Super admin can read all agent payouts"
  ON agent_payouts FOR SELECT TO authenticated
  USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Super admin can process agent payouts" ON agent_payouts;
CREATE POLICY "Super admin can process agent payouts"
  ON agent_payouts FOR UPDATE TO authenticated
  USING (public.is_super_admin(auth.uid()))
  WITH CHECK (public.is_super_admin(auth.uid()));
-- <<< END: supabase/migrations/20261222000009_super_admin_rls_and_self_guard.sql

-- >>> BEGIN: supabase/migrations/20261222000010_static_qris_proof_verification.sql
-- =============================================================================
-- Migration: Static QRIS Proof Upload & Admin/Super Admin Verification Flow
-- Additive & idempotent
-- =============================================================================

-- 1. Add WAITING_VERIFICATION to booking_status enum
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'booking_status') THEN
    ALTER TYPE booking_status ADD VALUE IF NOT EXISTS 'WAITING_VERIFICATION';
  END IF;
END $$;

-- 2. Add proof & verification audit columns on bookings
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS payment_proof_url TEXT,
  ADD COLUMN IF NOT EXISTS payment_proof_uploaded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS payment_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_verified_by UUID REFERENCES profiles(id) ON DELETE SET NULL;

-- 3. Update payments.status CHECK constraint to allow WAITING_VERIFICATION
DO $$
DECLARE
  v_con_name TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'payments') THEN
    SELECT con.conname INTO v_con_name
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE rel.relname = 'payments'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%status%'
    LIMIT 1;

    IF v_con_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE payments DROP CONSTRAINT %I', v_con_name);
    END IF;

    ALTER TABLE payments
      ADD CONSTRAINT payments_status_check
      CHECK (status IN ('UNPAID', 'WAITING_VERIFICATION', 'PAID', 'EXPIRED', 'FAILED', 'PAID_AFTER_EXPIRED', 'REFUNDED'));
  END IF;
END $$;

-- 4. Optional Supabase Storage bucket & read policy for payment proofs
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('payment-proofs', 'payment-proofs', true)
    ON CONFLICT (id) DO UPDATE SET public = true;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'storage' AND table_name = 'objects') THEN
    DROP POLICY IF EXISTS "Public read payment-proofs" ON storage.objects;
    CREATE POLICY "Public read payment-proofs"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'payment-proofs');
  END IF;
END $$;

-- 5. Atomic Customer Proof Upload (UNPAID -> WAITING_VERIFICATION)
CREATE OR REPLACE FUNCTION submit_payment_proof_atomic(
  p_booking_code VARCHAR,
  p_proof_url TEXT,
  p_uploader_id UUID DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_booking bookings%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  SELECT * INTO v_booking
  FROM bookings
  WHERE booking_code = p_booking_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 404, 'error', 'Pesanan tidak ditemukan.');
  END IF;

  IF v_booking.payment_status::TEXT = 'PAID' THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 409, 'error', 'Pesanan ini sudah lunas dan terverifikasi.');
  END IF;

  IF v_booking.payment_status::TEXT = 'WAITING_VERIFICATION' THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 409, 'error', 'Bukti pembayaran Anda sedang menunggu verifikasi Admin.');
  END IF;

  IF v_booking.payment_status::TEXT IN ('EXPIRED', 'CANCELLED', 'REFUNDED', 'PAID_AFTER_EXPIRED') THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 409, 'error', 'Pesanan sudah kedaluwarsa atau dibatalkan.');
  END IF;

  IF v_booking.payment_expired_at IS NOT NULL AND v_booking.payment_expired_at <= v_now THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 409, 'error', 'Batas waktu pembayaran QRIS sudah habis. Silakan buat pesanan baru.');
  END IF;

  UPDATE bookings
  SET payment_proof_url = p_proof_url,
      payment_proof_uploaded_at = v_now,
      payment_rejection_reason = NULL,
      payment_status = 'WAITING_VERIFICATION'::booking_status,
      updated_at = v_now
  WHERE id = v_booking.id;

  UPDATE payments
  SET status = 'WAITING_VERIFICATION',
      updated_at = v_now
  WHERE booking_id = v_booking.id;

  INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
  VALUES (
    v_booking.id, p_booking_code, v_booking.payment_reference, 'PROOF_UPLOADED', 'static_qris', 200,
    jsonb_build_object('proofUrl', p_proof_url, 'uploaderId', p_uploader_id),
    TRUE,
    'Customer uploaded QRIS payment proof; waiting admin verification'
  );

  RETURN jsonb_build_object(
    'ok', true,
    'status', 'WAITING_VERIFICATION',
    'bookingCode', p_booking_code,
    'proofUrl', p_proof_url,
    'uploadedAt', v_now
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. Atomic Admin / Super Admin Approval of Static QRIS Payment (WAITING_VERIFICATION/UNPAID -> PAID + Quota Confirmed + E-Ticket)
CREATE OR REPLACE FUNCTION approve_static_qris_payment_atomic(
  p_booking_code VARCHAR,
  p_admin_id UUID,
  p_notes TEXT DEFAULT NULL
) RETURNS JSONB AS $$
DECLARE
  v_booking bookings%ROWTYPE;
  v_ticket_code VARCHAR(40);
  v_now TIMESTAMPTZ := NOW();
BEGIN
  SELECT * INTO v_booking
  FROM bookings
  WHERE booking_code = p_booking_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 404, 'error', 'Pesanan tidak ditemukan.');
  END IF;

  -- Idempotency: prevent double quota deduction on repeated approval
  IF v_booking.payment_status::TEXT = 'PAID' THEN
    SELECT ticket_code INTO v_ticket_code FROM e_tickets WHERE booking_id = v_booking.id;
    RETURN jsonb_build_object(
      'ok', true,
      'alreadyProcessed', true,
      'status', 'PAID',
      'bookingCode', p_booking_code,
      'ticketCode', v_ticket_code
    );
  END IF;

  IF v_booking.payment_status::TEXT NOT IN ('WAITING_VERIFICATION', 'UNPAID') THEN
    RETURN jsonb_build_object(
      'ok', false,
      'httpStatus', 409,
      'error', 'Hanya pesanan berstatus WAITING_VERIFICATION atau UNPAID yang dapat disetujui di menu ini.'
    );
  END IF;

  PERFORM 1 FROM trip_schedules WHERE id = v_booking.schedule_id FOR UPDATE;

  UPDATE trip_schedules
  SET reserved_quota = GREATEST(0, reserved_quota - v_booking.total_pax),
      booked_quota = booked_quota + v_booking.total_pax,
      status = CASE
        WHEN (GREATEST(0, reserved_quota - v_booking.total_pax) + booked_quota + v_booking.total_pax) >= total_quota
          THEN 'SOLD_OUT'::schedule_status
        ELSE status
      END,
      version = version + 1,
      updated_at = v_now
  WHERE id = v_booking.schedule_id;

  UPDATE payments
  SET status = 'PAID',
      paid_at = v_now,
      updated_at = v_now
  WHERE booking_id = v_booking.id;

  UPDATE bookings
  SET payment_status = 'PAID'::booking_status,
      payment_rejection_reason = NULL,
      payment_verified_at = v_now,
      payment_verified_by = p_admin_id,
      paid_at = COALESCE(paid_at, v_now),
      updated_at = v_now
  WHERE id = v_booking.id;

  v_ticket_code := 'ETK-' || TO_CHAR(v_now, 'YYYYMMDD') || '-' || UPPER(SUBSTRING(REPLACE(uuid_generate_v4()::TEXT, '-', ''), 1, 8));
  INSERT INTO e_tickets (booking_id, ticket_code, qr_payload, status, issued_at)
  VALUES (v_booking.id, v_ticket_code, p_booking_code || '|' || v_ticket_code, 'ACTIVE', v_now)
  ON CONFLICT (booking_id) DO NOTHING;

  SELECT ticket_code INTO v_ticket_code FROM e_tickets WHERE booking_id = v_booking.id;

  INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
  VALUES (
    v_booking.id, p_booking_code, v_booking.payment_reference, 'ADMIN_APPROVE_PROOF', 'static_qris', 200,
    jsonb_build_object('adminId', p_admin_id, 'notes', p_notes, 'ticketCode', v_ticket_code),
    TRUE,
    'Static QRIS proof approved atomically; quota confirmed and ticket issued: ' || COALESCE(v_ticket_code, '-')
  );

  RETURN jsonb_build_object(
    'ok', true,
    'alreadyProcessed', false,
    'status', 'PAID',
    'bookingCode', p_booking_code,
    'ticketCode', v_ticket_code
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 7. Atomic Admin / Super Admin Rejection of Static QRIS Payment (allow re-upload OR cancel & release quota)
CREATE OR REPLACE FUNCTION reject_static_qris_payment_atomic(
  p_booking_code VARCHAR,
  p_admin_id UUID,
  p_reason TEXT,
  p_cancel_and_release BOOLEAN DEFAULT FALSE
) RETURNS JSONB AS $$
DECLARE
  v_booking bookings%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_should_cancel BOOLEAN;
  v_next_status VARCHAR(30);
BEGIN
  SELECT * INTO v_booking
  FROM bookings
  WHERE booking_code = p_booking_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 404, 'error', 'Pesanan tidak ditemukan.');
  END IF;

  IF v_booking.payment_status::TEXT = 'PAID' THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 409, 'error', 'Pesanan yang sudah PAID tidak dapat ditolak melalui alur ini.');
  END IF;

  IF v_booking.payment_status::TEXT IN ('CANCELLED', 'REFUNDED', 'EXPIRED') THEN
    RETURN jsonb_build_object('ok', false, 'httpStatus', 409, 'error', 'Pesanan sudah berstatus akhir (' || v_booking.payment_status::TEXT || ').');
  END IF;

  v_should_cancel := COALESCE(p_cancel_and_release, FALSE) OR (v_booking.payment_expired_at IS NOT NULL AND v_booking.payment_expired_at <= v_now);

  IF v_should_cancel THEN
    PERFORM 1 FROM trip_schedules WHERE id = v_booking.schedule_id FOR UPDATE;

    UPDATE trip_schedules
    SET reserved_quota = GREATEST(0, reserved_quota - v_booking.total_pax),
        status = CASE
          WHEN status = 'SOLD_OUT' AND (GREATEST(0, reserved_quota - v_booking.total_pax) + booked_quota) < total_quota
            THEN 'OPEN'::schedule_status
          ELSE status
        END,
        version = version + 1,
        updated_at = v_now
    WHERE id = v_booking.schedule_id;

    v_next_status := 'CANCELLED';

    UPDATE payments
    SET status = 'FAILED', updated_at = v_now
    WHERE booking_id = v_booking.id;
  ELSE
    -- Allow customer to re-upload clear payment proof while quota remains reserved until expired_at
    v_next_status := 'UNPAID';

    UPDATE payments
    SET status = 'UNPAID', updated_at = v_now
    WHERE booking_id = v_booking.id;
  END IF;

  UPDATE bookings
  SET payment_status = v_next_status::booking_status,
      payment_rejection_reason = p_reason,
      payment_verified_by = p_admin_id,
      updated_at = v_now
  WHERE id = v_booking.id;

  INSERT INTO payment_logs (booking_id, order_code, reference_id, event_type, provider, http_status, raw_payload, signature_valid, notes)
  VALUES (
    v_booking.id, p_booking_code, v_booking.payment_reference, 'ADMIN_REJECT_PROOF', 'static_qris', 200,
    jsonb_build_object('adminId', p_admin_id, 'reason', p_reason, 'nextStatus', v_next_status, 'quotaReleased', v_should_cancel),
    TRUE,
    format('Proof rejected (%s). Reason: %s', v_next_status, p_reason)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'status', v_next_status,
    'quotaReleased', v_should_cancel,
    'bookingCode', p_booking_code,
    'reason', p_reason
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 8. Restrict EXECUTE strictly to service_role
DO $$
DECLARE
  fn_sig TEXT;
  fn_list TEXT[] := ARRAY[
    'submit_payment_proof_atomic(character varying, text, uuid)',
    'approve_static_qris_payment_atomic(character varying, uuid, text)',
    'reject_static_qris_payment_atomic(character varying, uuid, text, boolean)'
  ];
BEGIN
  FOREACH fn_sig IN ARRAY fn_list LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn_sig);
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn_sig);
      END IF;
    END IF;
  END LOOP;
END $$;
-- <<< END: supabase/migrations/20261222000010_static_qris_proof_verification.sql

-- Reload PostgREST schema cache so new tables & columns are immediately visible
NOTIFY pgrst, 'reload schema';
