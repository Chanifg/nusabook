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
