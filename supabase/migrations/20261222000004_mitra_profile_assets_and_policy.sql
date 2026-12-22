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
