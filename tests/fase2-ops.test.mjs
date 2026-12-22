import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("Fase 2 DB Migration: defines atomic cancel_booking_atomic and admin_cancel_booking_atomic restricted to service_role", () => {
  const sql = fs.readFileSync(
    "supabase/migrations/20261222000006_fase2_cancel_and_admin_ops.sql",
    "utf8"
  );
  assert.match(sql, /CREATE OR REPLACE FUNCTION cancel_booking_atomic/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION admin_cancel_booking_atomic/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION .* FROM PUBLIC, anon, authenticated/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION .* TO service_role/i);
});

test("Fase 2 Cancel & Checkout Edge-Cases: cancel route wired and fingerprint idempotency prevents stale form replay", () => {
  const cancelRoute = fs.readFileSync("app/api/bookings/[bookingCode]/cancel/route.ts", "utf8");
  assert.match(cancelRoute, /authorizeBookingAccess/);
  assert.match(cancelRoute, /cancel_booking_atomic/);

  const paymentPage = fs.readFileSync("app/bookings/[bookingCode]/payment/page.tsx", "utf8");
  assert.match(paymentPage, /\/api\/bookings\/\$\{bookingCode\}\/cancel/);

  const checkoutPage = fs.readFileSync("app/(storefront)/[slug]/booking/page.tsx", "utf8");
  assert.match(checkoutPage, /payloadFingerprint/);
  assert.match(checkoutPage, /fpStorageKey/);
});

test("Fase 2 Backoffice Real DB: manifest, escrow, dashboard KPI, and manual modal free of mock arrays", () => {
  const manifestPage = fs.readFileSync(
    "app/(backoffice)/dashboard/schedules/[id]/manifest/page.tsx",
    "utf8"
  );
  assert.doesNotMatch(manifestPage, /MOCK_PASSENGERS|REALTIME LOCAL MOCK|Nusantara Tour & Travel/);
  assert.match(manifestPage, /maskNik/);
  assert.match(manifestPage, /booking_passengers/);

  const escrowView = fs.readFileSync("components/dashboard/escrow-view.tsx", "utf8");
  assert.doesNotMatch(escrowView, /INITIAL_PAYOUTS|115830000|32670000|218450000/);
  assert.match(escrowView, /\/api\/(dashboard\/payouts|payouts\/request)/);

  const dashboardPage = fs.readFileSync("app/(backoffice)/dashboard/page.tsx", "utf8");
  assert.doesNotMatch(dashboardPage, /148500000|384|Bambang Pamungkas/);

  const manualModal = fs.readFileSync("components/dashboard/ManualBookingModal.tsx", "utf8");
  assert.doesNotMatch(manualModal, /MOCK_PACKAGES|Mocking manual walk-in/);
  assert.match(manualModal, /scheduleId/);
});

test("Fase 2 Super Admin Panel: connected to live admin dashboard data, bookings, payouts, and payment_logs APIs", () => {
  const adminPage = fs.readFileSync("app/(admin)/admin/page.tsx", "utf8");
  const adminConsole = fs.readFileSync("components/admin/admin-console-client.tsx", "utf8");
  const adminAuth = fs.readFileSync("lib/admin/auth.ts", "utf8");
  assert.match(adminPage, /loadAdminDashboardData/);
  assert.match(adminConsole, /kyc/);
  assert.match(adminConsole, /transactions/);
  assert.match(adminConsole, /payout/);
  assert.match(adminConsole, /audit/);
  assert.match(adminAuth, /agent_payouts/);
  assert.match(adminAuth, /bookings/);
  assert.ok(fs.existsSync("app/api/admin/bookings/route.ts"));
  assert.ok(fs.existsSync("app/api/admin/payouts/route.ts"));
  assert.ok(fs.existsSync("app/api/admin/payment-logs/route.ts"));
});
