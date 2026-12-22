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
