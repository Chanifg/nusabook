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

-- Seed sample super_admin account (local testing) if auth.users exists
DO $$
DECLARE
  v_super_admin_id UUID := '00000000-0000-0000-0000-000000000199';
  v_pw_hash TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    v_pw_hash := crypt('SuperAdmin2026!', gen_salt('bf'));
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) VALUES (
      v_super_admin_id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'superadmin@nusabook.id',
      v_pw_hash,
      NOW(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Super Admin Nusabook","role":"super_admin"}'::jsonb,
      NOW(),
      NOW()
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO profiles (id, full_name, phone_number, role, verification_status, verified_at)
    VALUES (
      v_super_admin_id,
      'Super Admin Nusabook',
      '085184709553',
      'super_admin',
      'VERIFIED',
      NOW()
    ) ON CONFLICT (id) DO UPDATE SET
      role = 'super_admin',
      verification_status = 'VERIFIED';
  END IF;
END $$;
