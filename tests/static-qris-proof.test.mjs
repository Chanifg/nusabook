import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getPaymentGateway, StaticQrisProvider, STATIC_QRIS_MERCHANT } from "../lib/payment/index.ts";

const rootDir = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(rootDir, relPath), "utf8");
const exists = (relPath) => fs.existsSync(path.join(rootDir, relPath));

test("Authentic QRIS static image exists at public/images/qris-gerai-na.jpeg and matches JPEG header", () => {
  const imgPath = path.join(rootDir, "public", "images", "qris-gerai-na.jpeg");
  assert.equal(fs.existsSync(imgPath), true, "public/images/qris-gerai-na.jpeg must exist");
  const buf = fs.readFileSync(imgPath);
  assert.ok(buf.length > 10_000, "QRIS image must be non-empty and > 10KB");
  assert.equal(buf[0], 0xff, "JPEG magic byte 0");
  assert.equal(buf[1], 0xd8, "JPEG magic byte 1");
});

test("StaticQrisProvider & factory return Gerai NA merchant metadata and static image path", async () => {
  assert.equal(STATIC_QRIS_MERCHANT.imagePath, "/images/qris-gerai-na.jpeg");
  assert.equal(STATIC_QRIS_MERCHANT.merchantName, "MBL760134*Gerai NA");
  assert.equal(STATIC_QRIS_MERCHANT.nmid, "ID1024321643065");
  assert.equal(STATIC_QRIS_MERCHANT.printedBy, "93600022");

  const gw = getPaymentGateway("static_qris");
  assert.ok(gw instanceof StaticQrisProvider);
  const inv = await gw.createInvoice({
    bookingCode: "NBK-STATIC-01",
    amount: 350000,
    customerName: "Budi",
    customerEmail: "budi@example.com",
    customerPhone: "085184709553",
    tripTitle: "Open Trip Bromo",
  });
  assert.equal(inv.qrCodeUrl, "/images/qris-gerai-na.jpeg");
  assert.equal(inv.paymentMethod, "QRIS");
});

test("Migration 20261222000010 defines WAITING_VERIFICATION, proof columns, and atomic verify RPCs", () => {
  const mig = "supabase/migrations/20261222000010_static_qris_proof_verification.sql";
  assert.equal(exists(mig), true);
  const sql = read(mig);
  assert.ok(sql.includes("'WAITING_VERIFICATION'"));
  assert.ok(sql.includes("payment_proof_url"));
  assert.ok(sql.includes("payment_rejection_reason"));
  assert.ok(sql.includes("CREATE OR REPLACE FUNCTION submit_payment_proof_atomic"));
  assert.ok(sql.includes("CREATE OR REPLACE FUNCTION approve_static_qris_payment_atomic"));
  assert.ok(sql.includes("CREATE OR REPLACE FUNCTION reject_static_qris_payment_atomic"));
  assert.ok(sql.includes("Public read payment-proofs"));
});

test("Proof upload and admin verify-payment routes enforce security, magic bytes, and atomic RPCs", () => {
  const proofRoute = read("app/api/bookings/[bookingCode]/proof/route.ts");
  assert.ok(proofRoute.includes("export async function GET"));
  assert.ok(proofRoute.includes("authorizeBookingAccess"));
  assert.ok(proofRoute.includes("detectSafeImageFormat"));
  assert.ok(proofRoute.includes("submit_payment_proof_atomic"));
  assert.ok(proofRoute.includes("UPLOAD_PAYMENT_PROOF"));

  const verifyRoute = read("app/api/admin/bookings/[bookingCode]/verify-payment/route.ts");
  assert.ok(verifyRoute.includes("requireSuperAdmin"));
  assert.ok(verifyRoute.includes("approve_static_qris_payment_atomic"));
  assert.ok(verifyRoute.includes("reject_static_qris_payment_atomic"));
  assert.ok(verifyRoute.includes("PAYMENT_PAID"));
  assert.ok(verifyRoute.includes("PAYMENT_PROOF_REJECTED"));
});

test("Customer payment page & admin console render authentic QRIS Gerai NA and approval workflow", () => {
  const payPage = read("app/bookings/[bookingCode]/payment/page.tsx");
  assert.ok(payPage.includes("/images/qris-gerai-na.jpeg"));
  assert.ok(payPage.includes("MBL760134*Gerai NA"));
  assert.ok(payPage.includes("ID1024321643065"));
  assert.ok(payPage.includes("93600022"));
  assert.ok(payPage.includes("Salin Nominal"));
  assert.ok(payPage.includes("Simpan / Download Gambar QRIS"));
  assert.ok(payPage.includes("WAITING_VERIFICATION"));

  const adminUi = read("components/admin/admin-console-client.tsx");
  assert.ok(adminUi.includes("Menunggu Verifikasi"));
  assert.ok(adminUi.includes("Lihat Bukti Bayar"));
  assert.ok(adminUi.includes("Setujui Pembayaran (Approve)"));
  assert.ok(adminUi.includes("Tolak Pembayaran (Reject)"));
  assert.ok(adminUi.includes("verifyingProofLockRef"));
});
