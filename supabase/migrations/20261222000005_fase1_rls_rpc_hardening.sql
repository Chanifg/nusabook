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
