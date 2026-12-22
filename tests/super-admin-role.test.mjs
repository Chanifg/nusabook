import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(rootDir, relPath), "utf8");
const exists = (relPath) => fs.existsSync(path.join(rootDir, relPath));

test("Migration 20261222000008 adds super_admin role, verification columns, SECURITY DEFINER helper, and user_activity_logs", () => {
  const migPath = "supabase/migrations/20261222000008_super_admin_activity_and_verification.sql";
  assert.equal(exists(migPath), true, `${migPath} should exist`);
  const sql = read(migPath);

  assert.ok(sql.includes("ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'super_admin'"), "Should add 'super_admin' without removing 'superadmin'");
  assert.ok(sql.includes("verification_status"), "Should add verification_status to profiles");
  assert.ok(sql.includes("verification_notes"), "Should add verification_notes to profiles");
  assert.ok(sql.includes("public.is_super_admin"), "Should define SECURITY DEFINER helper to avoid RLS recursion");
  assert.ok(sql.includes("SECURITY DEFINER"), "Helper function must use SECURITY DEFINER");
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS user_activity_logs"), "Should create user_activity_logs table");
  assert.ok(sql.includes("superadmin@nusabook.id"), "Should seed local test super_admin account");
});

test("Auth guards and routes consistently accept both 'superadmin' and 'super_admin'", () => {
  const guardsSrc = read("lib/auth/guards.ts");
  assert.ok(guardsSrc.includes("export function isSuperAdminRole"), "Should export isSuperAdminRole helper");
  assert.ok(guardsSrc.includes('role === "superadmin" || role === "super_admin"'), "Should accept both legacy superadmin and super_admin");

  const adminAuthSrc = read("lib/admin/auth.ts");
  assert.ok(adminAuthSrc.includes("isSuperAdminRole"), "lib/admin/auth.ts should use isSuperAdminRole");

  const adminLayoutSrc = read("app/(admin)/layout.tsx");
  assert.ok(adminLayoutSrc.includes("isSuperAdminRole"), "Admin layout should allow both superadmin and super_admin");

  const loginSrc = read("app/(auth)/login/page.tsx");
  assert.ok(loginSrc.includes('"super_admin"'), "Login page should recognize super_admin role redirect");
});

test("Non-blocking activity logger and Super Admin API routes enforce strict guard and zero impersonation", () => {
  const loggerPath = "lib/activity/logger.ts";
  assert.equal(exists(loggerPath), true, `${loggerPath} should exist`);
  const loggerSrc = read(loggerPath);
  assert.ok(loggerSrc.includes("try {"), "Logger must swallow failures non-blockingly");
  assert.ok(loggerSrc.includes("catch {"), "Logger must catch errors silently");
  assert.ok(loggerSrc.includes("user_activity_logs"), "Logger inserts into user_activity_logs");

  const usersApi = read("app/api/admin/users/route.ts");
  assert.ok(usersApi.includes("requireSuperAdmin"), "GET /api/admin/users must guard with requireSuperAdmin");

  const userDetailApi = read("app/api/admin/users/[id]/route.ts");
  assert.ok(userDetailApi.includes("requireSuperAdmin"), "GET /api/admin/users/[id] must guard with requireSuperAdmin");
  assert.ok(!userDetailApi.includes("export async function DELETE"), "User inspector must be read-only (no DELETE)");
  assert.ok(!userDetailApi.includes("export async function PATCH"), "User inspector must be read-only (no PATCH)");

  const verifyApi = read("app/api/admin/users/[id]/verify/route.ts");
  assert.ok(verifyApi.includes("requireSuperAdmin"), "POST /api/admin/users/[id]/verify must guard with requireSuperAdmin");
  assert.ok(verifyApi.includes("id === auth.userId"), "Verify route must block Super Admin from modifying self account");
  assert.ok(verifyApi.includes("isSuperAdminRole(targetProfile.role)"), "Verify route must protect super_admin role accounts");
  assert.ok(verifyApi.includes("email_confirm: true"), "Approve action should sync Supabase Auth email_confirm: true");
  assert.ok(verifyApi.includes("ACCOUNT_VERIFIED"), "Should log ACCOUNT_VERIFIED");
  assert.ok(verifyApi.includes("ACCOUNT_REJECTED"), "Should log ACCOUNT_REJECTED");
  assert.ok(!verifyApi.includes("password:"), "Verification route must never modify user password");
  assert.ok(!verifyApi.includes("generateLink"), "Must not generate impersonation/magic login links");
});

test("Admin shell & console provide read-only Monitoring Aktivitas and Manajemen & Verifikasi Akun without impersonation", () => {
  const shellSrc = read("components/admin/admin-shell.tsx");
  assert.ok(shellSrc.includes("Monitoring Aktivitas"), "Admin sidebar should have Monitoring Aktivitas");
  assert.ok(shellSrc.includes("Manajemen & Verifikasi Akun"), "Admin sidebar should have Manajemen & Verifikasi Akun");
  assert.ok(shellSrc.includes("superAdminOnly"), "Super Admin menus should be scoped via superAdminOnly");

  const consoleSrc = read("components/admin/admin-console-client.tsx");
  assert.ok(consoleSrc.includes("Mode Pantau (Read-Only)"), "Monitoring UI must display Mode Pantau (Read-Only) badge");
  assert.ok(consoleSrc.includes("Tanpa Impersonation"), "Account management UI should state Tanpa Impersonation");
  assert.ok(consoleSrc.includes("Verifikasi Akun"), "Account management UI should support Verifikasi Akun");
  assert.ok(consoleSrc.includes("Tolak Verifikasi"), "Account management UI should support Tolak Verifikasi");
  assert.ok(consoleSrc.includes("Akun Sendiri (Terlindungi)"), "Account management UI must protect current Super Admin from self-modification");
  assert.ok(!consoleSrc.includes("Masuk sebagai User"), "Must NOT include any impersonation button");
  assert.ok(!consoleSrc.includes("/impersonate"), "Must NOT call any impersonate endpoint");
});

test("Non-recursive RLS migration 20261222000009 covers profiles insert/select/update and Super Admin read policies", () => {
  const rlsMig = "supabase/migrations/20261222000009_super_admin_rls_and_self_guard.sql";
  assert.equal(exists(rlsMig), true, `${rlsMig} should exist`);
  const sql = read(rlsMig);
  assert.ok(sql.includes("public.is_super_admin(auth.uid())"), "Must use non-recursive SECURITY DEFINER helper");
  assert.ok(sql.includes("Users can insert their own profile"), "Must allow authenticated users to insert own customer/agent_owner profile");
  assert.ok(sql.includes("id <> auth.uid()"), "Super Admin profile verification policy must exclude self-modification");
});
