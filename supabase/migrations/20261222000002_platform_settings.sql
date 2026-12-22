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
