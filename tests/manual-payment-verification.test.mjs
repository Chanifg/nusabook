import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  generateUniqueCode,
  calculatePayableAmount,
  getPlatformPaymentAccounts,
} from "../lib/payment/platform-accounts.ts";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

test("Manual Payment Task 1: Migration adds WAITING_VERIFICATION, unique_code, payable_amount, payment_proof_url, and payment-proofs bucket", () => {
  const migPath = "supabase/migrations/20261222000001_manual_payment_verification.sql";
  assert.equal(exists(migPath), true, "Migration file must exist");
  const sql = read(migPath);
  assert.ok(sql.includes("WAITING_VERIFICATION"), "Must add WAITING_VERIFICATION enum value");
  assert.ok(sql.includes("unique_code"), "Must add unique_code column");
  assert.ok(sql.includes("payable_amount"), "Must add payable_amount column");
  assert.ok(sql.includes("payment_proof_url"), "Must add payment_proof_url column");
  assert.ok(sql.includes("payment-proofs"), "Must create payment-proofs storage bucket");

  const types = read("types/database.types.ts");
  assert.ok(types.includes("WAITING_VERIFICATION"), "BookingStatus type must include WAITING_VERIFICATION");
});

test("Manual Payment Task 2: Unique code generator (101-999), payable amount calculation, and platform accounts", () => {
  for (let i = 0; i < 30; i++) {
    const code = generateUniqueCode();
    assert.ok(code >= 101 && code <= 999, `Unique code ${code} must be between 101 and 999`);
  }
  assert.equal(calculatePayableAmount(250000, 147), 250147);

  const accounts = getPlatformPaymentAccounts();
  assert.ok(accounts.qris.merchantName.length > 0, "QRIS merchant name must be set");
  assert.ok(accounts.banks.length >= 1, "At least one platform bank account must be configured");
});

test("Manual Payment Task 3: Proof upload API validates files and updates WAITING_VERIFICATION, and Payment Page renders upload UI", () => {
  assert.equal(exists("app/api/bookings/[bookingCode]/proof/route.ts"), true);
  const proofApi = read("app/api/bookings/[bookingCode]/proof/route.ts");
  assert.ok(proofApi.includes("WAITING_VERIFICATION"), "Proof upload API must set WAITING_VERIFICATION");
  assert.ok(proofApi.includes("payment-proofs"), "Proof upload API must upload to payment-proofs bucket");
  assert.ok(proofApi.includes("MAX_FILE_SIZE_BYTES"), "Proof upload API must enforce file size limit");

  const paymentPage = read("app/bookings/[bookingCode]/payment/page.tsx");
  assert.ok(paymentPage.includes("/proof"), "Payment page must submit proof to /api/bookings/[bookingCode]/proof");
  assert.ok(paymentPage.includes("WAITING_VERIFICATION"), "Payment page must handle WAITING_VERIFICATION state");
  assert.ok(paymentPage.includes("QRIS Nusabook"), "Payment page must show QRIS Nusabook option");
});

test("Manual Payment Task 4 & 5: Super Admin verification API & Console UI handle approve, request_reupload, and reject_cancel", () => {
  assert.equal(exists("app/api/admin/bookings/[bookingCode]/verify-payment/route.ts"), true);
  const verifyApi = read("app/api/admin/bookings/[bookingCode]/verify-payment/route.ts");
  assert.ok(verifyApi.includes("requireSuperAdmin"), "Verify payment API must enforce requireSuperAdmin");
  assert.ok(verifyApi.includes("confirm_trip_quota"), "Approve action must call confirm_trip_quota");
  assert.ok(verifyApi.includes("release_trip_quota"), "Reject cancel action must call release_trip_quota");

  const consoleUi = read("components/admin/admin-console-client.tsx");
  assert.ok(consoleUi.includes("WAITING_VERIFICATION"), "Admin console must filter WAITING_VERIFICATION");
  assert.ok(consoleUi.includes("verify-payment"), "Admin console must call verify-payment endpoint");
  assert.ok(consoleUi.includes("Periksa Bukti"), "Admin console must have Periksa Bukti button");
});
