import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  generateSecureBookingCode,
  signBookingToken,
  verifyBookingToken,
} from "../lib/security/booking-token.ts";
import { TripayPaymentProvider } from "../lib/payment/providers/tripay-provider.ts";

test("Fase 1 DB Hardening: migration drops public booking INSERT and revokes SECURITY DEFINER RPCs", () => {
  const sql = fs.readFileSync(
    "supabase/migrations/20261222000005_fase1_rls_rpc_hardening.sql",
    "utf8"
  );

  assert.match(sql, /DROP POLICY IF EXISTS "Public guest booking insertion" ON bookings/i);
  assert.match(sql, /DROP POLICY IF EXISTS "Public guest passenger insertion" ON booking_passengers/i);
  assert.match(sql, /deleted_at IS NULL/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION create_manual_booking_atomic/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION resolve_flagged_booking_atomic/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION .* FROM PUBLIC, anon, authenticated/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION .* TO service_role/i);
});

test("Fase 1 Booking Token: high-entropy code and HMAC verification prevent IDOR enumeration", () => {
  const codeA = generateSecureBookingCode();
  const codeB = generateSecureBookingCode();
  assert.match(codeA, /^NSB-\d{8}-[A-Z0-9]{8}$/);
  assert.notEqual(codeA, codeB);

  const tokenA = signBookingToken(codeA);
  assert.equal(verifyBookingToken(codeA, tokenA), true);
  assert.equal(verifyBookingToken(codeB, tokenA), false);
  assert.equal(verifyBookingToken(codeA, "forged"), false);
  assert.equal(verifyBookingToken(codeA, ""), false);
});

test("Fase 1 Endpoint Security: IDOR guards, fail-closed middleware, PDF XSS escape, and atomic ordering", () => {
  const bookingDetailRoute = fs.readFileSync("app/api/bookings/[bookingCode]/route.ts", "utf8");
  assert.match(bookingDetailRoute, /authorizeBookingAccess/);
  assert.match(bookingDetailRoute, /sanitizePublicAgent/);

  const qrisImageRoute = fs.readFileSync("app/api/qris/image/route.ts", "utf8");
  assert.match(qrisImageRoute, /authorizeBookingAccess/);

  const bookingsRoute = fs.readFileSync("app/api/bookings/route.ts", "utf8");
  const lockIndex = bookingsRoute.indexOf("create_booking_with_payment_atomic");
  const gatewayIndex = bookingsRoute.indexOf("paymentGateway.createInvoice");
  assert.ok(lockIndex !== -1 && gatewayIndex !== -1 && lockIndex < gatewayIndex);
  assert.match(bookingsRoute, /INVOICE_FAILED/);

  const middleware = fs.readFileSync("middleware.ts", "utf8");
  assert.doesNotMatch(middleware, /catch\s*\{\s*return NextResponse\.next\(\)/);
  assert.match(middleware, /\/api\/financials/);
  assert.match(middleware, /\/api\/manifest/);
  assert.match(middleware, /\/api\/bookings\/manual/);

  const checkinRoute = fs.readFileSync("app/api/manifest/checkin/route.ts", "utf8");
  assert.match(checkinRoute, /requireAgentOwner/);
  assert.match(checkinRoute, /payment_status !== "PAID"/);

  const pdfRoute = fs.readFileSync("app/api/manifest/[scheduleId]/pdf/route.ts", "utf8");
  assert.match(pdfRoute, /<title>MANIFES PENUMPANG - \$\{escapeHtml\(tripTitle\)\}/);
});

test("Fase 1 Payment Channels: Tripay supports QRIS and VA channels cleanly", async () => {
  const tripay = new TripayPaymentProvider();
  const vaInvoice = await tripay.createInvoice({
    bookingCode: "NSB-TEST-VA01",
    amount: 12_500_000,
    customerName: "Rizky",
    customerEmail: "rizky@example.com",
    customerPhone: "08123456789",
    tripTitle: "Group Komodo 5 Pax",
    paymentMethod: "BCAVA",
  });
  assert.equal(vaInvoice.paymentMethod, "BCAVA");
  assert.equal(vaInvoice.amount, 12_500_000);
  assert.ok(vaInvoice.virtualAccountNumber);
});
