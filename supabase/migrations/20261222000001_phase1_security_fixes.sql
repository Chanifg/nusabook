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

CREATE POLICY "Customers can read own bookings"
  ON bookings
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
