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
