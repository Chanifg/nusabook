import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import {
  computeGroupPricing,
  validateQrisAmountLimit,
  resolveSchedulePricing,
  QRIS_MAX_AMOUNT,
} from "../lib/payment/pricing.ts";
import { TripayPaymentProvider } from "../lib/payment/providers/tripay-provider.ts";
import { MockPaymentProvider } from "../lib/payment/mock-provider.ts";
import { getPaymentGateway } from "../lib/payment/index.ts";
import { encryptNik } from "../lib/security/pdp-crypto.ts";

test("Phase 1 Pricing: menghitung harga, diskon grup, fee 2%, dan menolak pax/harga manipulatif", () => {
  const twoPax = computeGroupPricing(250000, 2);
  assert.equal(twoPax.totalAmount, 500000);
  assert.equal(twoPax.groupDiscountPercent, 0);
  assert.equal(twoPax.platformFee, 10000);
  assert.equal(twoPax.agentPayoutAmount, 490000);

  const fivePax = computeGroupPricing(250000, 5);
  assert.equal(fivePax.baseSubtotal, 1250000);
  assert.equal(fivePax.groupDiscountPercent, 10);
  assert.equal(fivePax.totalAmount, 1125000);

  assert.throws(() => computeGroupPricing(250000, 0));
  assert.throws(() => computeGroupPricing(250000, -3));
  assert.throws(() => computeGroupPricing(250000, 1.5));
  assert.throws(() => computeGroupPricing(0, 2));
});

test("Phase 1 QRIS Cap: menolak transaksi QRIS melebihi Rp10.000.000 namun mengizinkan VA/Transfer", () => {
  assert.doesNotThrow(() => validateQrisAmountLimit(QRIS_MAX_AMOUNT, "QRIS"));
  assert.throws(
    () => validateQrisAmountLimit(QRIS_MAX_AMOUNT + 1, "QRIS"),
    /melebihi batas maksimal QRIS/
  );
  assert.doesNotThrow(() =>
    validateQrisAmountLimit(QRIS_MAX_AMOUNT + 500000, "MANUAL_BANK_TRANSFER")
  );
});

test("Phase 1 Pricing Authority: resolveSchedulePricing mengabaikan manipulasi harga klien", async () => {
  const sampleScheduleId = "33333333-3333-3333-3333-333333333333";
  const sampleAgentId = "11111111-1111-1111-1111-111111111111";
  const unitPrice = 250000;

  const mockDb = {
    from() {
      let targetId = "";
      const chain = {
        select() {
          return chain;
        },
        eq(_col, val) {
          targetId = val;
          return chain;
        },
        is() {
          return chain;
        },
        async maybeSingle() {
          if (targetId !== sampleScheduleId) {
            return { data: null, error: null };
          }
          return {
            data: {
              id: sampleScheduleId,
              departure_date: "2099-10-20",
              price_per_pax: unitPrice,
              status: "OPEN",
              deleted_at: null,
              tour_packages: {
                id: "22222222-2222-2222-2222-222222222222",
                title: "Sunrise Lava Tour Merapi",
                agent_id: sampleAgentId,
                is_published: true,
                deleted_at: null,
                travel_agents: {
                  id: sampleAgentId,
                  is_active: true,
                },
              },
            },
            error: null,
          };
        },
      };
      return chain;
    },
  };

  const resolved = await resolveSchedulePricing(sampleScheduleId, 3, mockDb);
  assert.ok(resolved);
  assert.equal(resolved.agentId, sampleAgentId);
  assert.equal(resolved.pricePerPax, Math.round(unitPrice));
  assert.equal(resolved.totalAmount, computeGroupPricing(unitPrice, 3).totalAmount);
  assert.equal(resolved.source, "database");

  const unknown = await resolveSchedulePricing("non-existent-schedule-id", 2, mockDb);
  assert.equal(unknown, null);
});

test("Phase 1 Webhook Security: menolak SIMULATED_TEST_SIGNATURE, signature field-tunggal, dan payload termodifikasi", async () => {
  const privateKey = "super_secret_live_key";
  const provider = new TripayPaymentProvider({
    apiKey: "live_api_key",
    privateKey,
    merchantCode: "T9999",
  });

  const payload = {
    merchant_ref: "NSB-20261222-ABCD",
    status: "PAID",
    total_amount: 500000,
  };
  const rawBody = JSON.stringify(payload);

  // 1. SIMULATED_TEST_SIGNATURE must always fail
  const simCheck = await provider.verifyCallback(
    payload,
    { "x-callback-signature": "SIMULATED_TEST_SIGNATURE" },
    rawBody
  );
  assert.equal(simCheck.isValid, false);

  // 2. Single-field bookingCode HMAC must fail
  const singleFieldSig = crypto
    .createHmac("sha256", privateKey)
    .update(payload.merchant_ref)
    .digest("hex");
  const singleCheck = await provider.verifyCallback(
    { bookingCode: payload.merchant_ref, status: "PAID", total_amount: 500000 },
    { "x-callback-signature": singleFieldSig }
  );
  assert.equal(singleCheck.isValid, false);

  // 3. Valid full rawBody HMAC passes
  const validSig = crypto
    .createHmac("sha256", privateKey)
    .update(rawBody)
    .digest("hex");
  const validCheck = await provider.verifyCallback(
    payload,
    { "x-callback-signature": validSig },
    rawBody
  );
  assert.equal(validCheck.isValid, true);
  assert.equal(validCheck.paidAmount, 500000);
});

test("Phase 1 Production Hardening: memblokir mock provider, default key PDP, dan QRIS > 10jt di Tripay", async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevPdpKey = process.env.PDP_ENCRYPTION_KEY;
  const prevMockSecret = process.env.MOCK_WEBHOOK_SECRET;

  try {
    process.env.NODE_ENV = "production";
    delete process.env.PDP_ENCRYPTION_KEY;

    assert.throws(() => getPaymentGateway("mock"), /tidak diizinkan/);
    assert.throws(() => encryptNik("3507041234560001"), /PDP_ENCRYPTION_KEY/);

    const mockProvider = new MockPaymentProvider();
    await assert.rejects(
      () =>
        mockProvider.createInvoice({
          bookingCode: "NSB-PROD-1",
          amount: 100000,
          customerName: "Test",
          customerEmail: "test@example.com",
          customerPhone: "08123",
          tripTitle: "Trip",
        }),
      /dilarang/
    );

    const mockCb = await mockProvider.verifyCallback({
      bookingCode: "NSB-PROD-1",
      status: "PAID",
    });
    assert.equal(mockCb.isValid, false);

    process.env.NODE_ENV = "test";
    process.env.MOCK_WEBHOOK_SECRET = "expected_secret";
    const badSecretCb = await mockProvider.verifyCallback(
      { bookingCode: "NSB-TEST-1", status: "PAID" },
      { "x-mock-callback-secret": "wrong_secret" }
    );
    assert.equal(badSecretCb.isValid, false);

    const tripay = new TripayPaymentProvider();
    await assert.rejects(
      () =>
        tripay.createInvoice({
          bookingCode: "NSB-OVER-10M",
          amount: 10_500_000,
          customerName: "Group",
          customerEmail: "group@example.com",
          customerPhone: "08123",
          tripTitle: "Group Trip",
        }),
      /melebihi batas maksimal QRIS/
    );
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    if (prevPdpKey !== undefined) process.env.PDP_ENCRYPTION_KEY = prevPdpKey;
    else delete process.env.PDP_ENCRYPTION_KEY;
    if (prevMockSecret !== undefined) process.env.MOCK_WEBHOOK_SECRET = prevMockSecret;
    else delete process.env.MOCK_WEBHOOK_SECRET;
  }
});

test("Phase 1 Route & Migration Audits: seluruh celah blocker telah dihapus", () => {
  const paymentPage = fs.readFileSync("app/bookings/[bookingCode]/payment/page.tsx", "utf8");
  assert.equal(paymentPage.includes("SIMULATED_TEST_SIGNATURE"), false);

  const patchRoute = fs.readFileSync("app/api/bookings/[bookingCode]/route.ts", "utf8");
  assert.ok(patchRoute.includes("maskNik"));
  assert.ok(patchRoute.includes("403"));

  const webhookRoute = fs.readFileSync("app/api/webhooks/payment/route.ts", "utf8");
  assert.ok(webhookRoute.includes("PAID_AFTER_EXPIRED"));
  assert.ok(webhookRoute.includes("alreadyProcessed"));
  assert.ok(webhookRoute.includes("paidAmount !== expectedAmount"));

  const adminVerify = fs.readFileSync("app/api/admin/agents/[id]/verify/route.ts", "utf8");
  assert.ok(adminVerify.includes("requireSuperAdmin"));

  const payoutApprove = fs.readFileSync("app/api/admin/payouts/[id]/approve/route.ts", "utf8");
  assert.ok(payoutApprove.includes("requireSuperAdmin"));
  assert.ok(payoutApprove.includes("agent_payouts"));

  const manualRoute = fs.readFileSync("app/api/bookings/manual/route.ts", "utf8");
  assert.ok(manualRoute.includes("requireAgentOwner"));

  const cronRoute = fs.readFileSync("app/api/cron/expire-bookings/route.ts", "utf8");
  assert.ok(cronRoute.includes("CRON_SECRET"));

  const manifestPdf = fs.readFileSync("app/api/manifest/[scheduleId]/pdf/route.ts", "utf8");
  assert.ok(manifestPdf.includes("requireAgentOwner"));
  assert.ok(manifestPdf.includes("escapeHtml"));

  const manifestCsv = fs.readFileSync("app/api/manifest/export/route.ts", "utf8");
  assert.ok(manifestCsv.includes("requireAgentOwner"));

  const financialsCsv = fs.readFileSync("app/api/financials/export/route.ts", "utf8");
  assert.ok(financialsCsv.includes("requireAgentOwner"));

  const excelManifest = fs.readFileSync("app/api/manifest/[scheduleId]/excel/route.ts", "utf8");
  assert.ok(excelManifest.includes("maskNik"));

  const loginPage = fs.readFileSync("app/(auth)/login/page.tsx", "utf8");
  assert.ok(loginPage.includes('process.env.NODE_ENV !== "production"'));

  const accountPage = fs.readFileSync("app/account/page.tsx", "utf8");
  assert.equal(accountPage.includes("DEFAULT_DEMO_CUSTOMER"), false);
  assert.equal(accountPage.includes("DEFAULT_SAVED_TRAVELERS"), false);

  const migrationSql = fs.readFileSync(
    "supabase/migrations/20261222000001_phase1_security_fixes.sql",
    "utf8"
  );
  assert.ok(migrationSql.includes("PAID_AFTER_EXPIRED"));
  assert.ok(migrationSql.includes("DROP POLICY IF EXISTS"));
  assert.ok(migrationSql.includes("encrypt_passenger_nik"));
});
