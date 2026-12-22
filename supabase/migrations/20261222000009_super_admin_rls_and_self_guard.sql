-- =============================================================================
-- Migration: Complete Non-Recursive RLS Policies for Super Admin & Profiles
-- Safe, additive, idempotent (uses SECURITY DEFINER helper public.is_super_admin)
-- =============================================================================

-- Ensure SECURITY DEFINER helper exists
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

-- 1. Profiles: allow newly signed-up user to create their own non-privileged profile
DROP POLICY IF EXISTS "Users can insert their own profile" ON profiles;
CREATE POLICY "Users can insert their own profile"
  ON profiles FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = id
    AND role::text IN ('customer', 'agent_owner')
  );

-- Allow Super Admin to read all profiles (non-recursive)
DROP POLICY IF EXISTS "Super admin can read all profiles" ON profiles;
CREATE POLICY "Super admin can read all profiles"
  ON profiles FOR SELECT TO authenticated
  USING (public.is_super_admin(auth.uid()));

-- Allow Super Admin to verify/reject other accounts (never self-reject/demote)
DROP POLICY IF EXISTS "Super admin can update user verification" ON profiles;
CREATE POLICY "Super admin can update user verification"
  ON profiles FOR UPDATE TO authenticated
  USING (public.is_super_admin(auth.uid()) AND id <> auth.uid())
  WITH CHECK (public.is_super_admin(auth.uid()) AND id <> auth.uid());

-- 2. Travel Agents: Super Admin full read & KYC verification update
DROP POLICY IF EXISTS "Super admin can read all travel agents" ON travel_agents;
CREATE POLICY "Super admin can read all travel agents"
  ON travel_agents FOR SELECT TO authenticated
  USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Super admin can verify travel agents" ON travel_agents;
CREATE POLICY "Super admin can verify travel agents"
  ON travel_agents FOR UPDATE TO authenticated
  USING (public.is_super_admin(auth.uid()))
  WITH CHECK (public.is_super_admin(auth.uid()));

-- 3. Bookings, Payments & Passengers: Super Admin read-only visibility
DROP POLICY IF EXISTS "Super admin can read all bookings" ON bookings;
CREATE POLICY "Super admin can read all bookings"
  ON bookings FOR SELECT TO authenticated
  USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Super admin can read all booking passengers" ON booking_passengers;
CREATE POLICY "Super admin can read all booking passengers"
  ON booking_passengers FOR SELECT TO authenticated
  USING (public.is_super_admin(auth.uid()));

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'payments') THEN
    DROP POLICY IF EXISTS "Super admin can read all payments" ON payments;
    CREATE POLICY "Super admin can read all payments"
      ON payments FOR SELECT TO authenticated
      USING (public.is_super_admin(auth.uid()));
  END IF;
END $$;

-- 4. Agent Payouts: Super Admin read & payout approval
DROP POLICY IF EXISTS "Super admin can read all agent payouts" ON agent_payouts;
CREATE POLICY "Super admin can read all agent payouts"
  ON agent_payouts FOR SELECT TO authenticated
  USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Super admin can process agent payouts" ON agent_payouts;
CREATE POLICY "Super admin can process agent payouts"
  ON agent_payouts FOR UPDATE TO authenticated
  USING (public.is_super_admin(auth.uid()))
  WITH CHECK (public.is_super_admin(auth.uid()));
