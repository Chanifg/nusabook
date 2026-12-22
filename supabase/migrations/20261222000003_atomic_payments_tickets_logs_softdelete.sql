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
