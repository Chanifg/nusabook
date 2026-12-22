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
