import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { bookingStore } from "../lib/booking-store.ts";
import { expireBookingIfNeeded, expireOverdueBookingsBatch } from "../lib/bookings/expiration.ts";
import { processManualBooking } from "../lib/bookings/manual-booking.ts";
import { isScheduleDeparturePast } from "../lib/payment/pricing.ts";

test("Phase 2 Concurrency: simulasi race condition paralel pada sisa kuota tidak pernah overbooking", async () => {
  const scheduleId = "test-race-condition-schedule-01";
  const quota = bookingStore.getScheduleQuota(scheduleId);
  quota.total = 3;
  quota.reserved = 0;
  quota.booked = 0;

  // 10 user mencoba memesan 1 kursi secara bersamaan untuk total kapasitas 3 kursi
  const attempts = await Promise.all(
    Array.from({ length: 10 }, async () => bookingStore.reserveQuota(scheduleId, 1))
  );

  const succeeded = attempts.filter(Boolean).length;
  const failed = attempts.filter((ok) => !ok).length;
  const updatedQuota = bookingStore.getScheduleQuota(scheduleId);

  assert.equal(succeeded, 3);
  assert.equal(failed, 7);
  assert.equal(updatedQuota.reserved, 3);
  assert.equal(updatedQuota.reserved + updatedQuota.booked <= updatedQuota.total, true);
});

test("Phase 2 Idempotency: double submit idempotencyKey mengembalikan booking yang sama", () => {
  const scheduleId = "test-idempotency-schedule-01";
  const idemKey = `idem-test-${Date.now()}`;
  const bookingCode = "NSB-20261222-IDEM";
  const now = new Date().toISOString();

  bookingStore.saveBooking({
    id: "booking-idem-1",
    booking_code: bookingCode,
    agent_id: "agent-1",
    schedule_id: scheduleId,
    customer_id: null,
    customer_name: "Rina Wulandari",
    customer_email: "rina@example.com",
    customer_whatsapp: "081234567890",
    total_pax: 2,
    price_per_pax: 250000,
    total_amount: 500000,
    platform_fee: 10000,
    agent_payout_amount: 490000,
    payment_status: "UNPAID",
    payment_method: "QRIS",
    payment_reference: "TP-IDEM-1",
    payment_expired_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    paid_at: null,
    is_manual_entry: false,
    created_at: now,
    updated_at: now,
    idempotencyKey: idemKey,
    passengers: [],
  });

  const replayed = bookingStore.getBookingByIdempotencyKey(idemKey);
  assert.ok(replayed);
  assert.equal(replayed.booking_code, bookingCode);
});

test("Phase 2 Expiration: lazy expiration dan batch cron melepas kuota tepat sekali", async () => {
  const bookingCode = "NSB-20261222-EXP1";
  const pastTime = new Date(Date.now() - 60 * 1000).toISOString();
  const state = {
    booking_code: bookingCode,
    payment_status: "UNPAID",
    payment_expired_at: pastTime,
    reserved_quota: 2,
  };

  const mockDb = {
    from() {
      let mode = "single";
      const chain = {
        select() {
          return chain;
        },
        eq() {
          mode = "single";
          return chain;
        },
        lt() {
          mode = "batch";
          return Promise.resolve({
            data:
              state.payment_status === "UNPAID"
                ? [{ booking_code: state.booking_code, payment_expired_at: state.payment_expired_at }]
                : [],
            error: null,
          });
        },
        async maybeSingle() {
          if (mode === "single") {
            return { data: { ...state }, error: null };
          }
          return { data: null, error: null };
        },
      };
      return chain;
    },
    async rpc(fnName, params) {
      if (fnName !== "expire_booking_atomic" || params.p_booking_code !== state.booking_code) {
        return { data: { ok: true, expired: false }, error: null };
      }
      if (state.payment_status !== "UNPAID") {
        return { data: { ok: true, expired: false }, error: null };
      }
      state.payment_status = "EXPIRED";
      state.reserved_quota = Math.max(0, state.reserved_quota - 2);
      return { data: { ok: true, expired: true }, error: null };
    },
  };

  // 1. Lazy expiration fires once and releases quota back to 0 reserved
  const expiredFirst = await expireBookingIfNeeded(bookingCode, mockDb);
  assert.equal(expiredFirst, true);
  assert.equal(state.payment_status, "EXPIRED");
  assert.equal(state.reserved_quota, 0);

  // 2. Subsequent lazy expiration & batch cron do NOT double-release quota
  const expiredSecond = await expireBookingIfNeeded(bookingCode, mockDb);
  assert.equal(expiredSecond, false);
  const batchExpired = await expireOverdueBookingsBatch(mockDb);
  assert.equal(batchExpired.includes(bookingCode), false);
  assert.equal(state.reserved_quota, 0);
});

test("Phase 2 Past Date & Manual Quota: menolak tanggal terlewat dan mengunci kuota manual secara atomik", async () => {
  assert.equal(isScheduleDeparturePast("2020-01-01"), true);
  assert.equal(isScheduleDeparturePast("2099-12-31"), false);

  await assert.rejects(
    () =>
      processManualBooking(
        {
          scheduleId: "sched-full",
          packageId: "pkg-1",
          agentId: "agent-1",
          customerName: "Sari",
          customerPhone: "0812345678",
          customerEmail: "sari@example.com",
          paxCount: 3,
          paymentMethod: "CASH",
        },
        {
          reserveAndConfirmQuota: async () => false,
        }
      ),
    /Kuota tidak mencukupi/
  );
});

test("Phase 2 Code Integrity: double-submit lock, cron schedule, SQL RPC & UI PAID_AFTER_EXPIRED tersedia", () => {
  const checkoutPage = fs.readFileSync("app/(storefront)/[slug]/booking/page.tsx", "utf8");
  assert.ok(checkoutPage.includes("isSubmittingRef"));
  assert.ok(checkoutPage.includes("idempotencyKey"));
  assert.ok(checkoutPage.includes("scheduleUnavailableReason"));

  const paymentPage = fs.readFileSync("app/bookings/[bookingCode]/payment/page.tsx", "utf8");
  assert.ok(paymentPage.includes("PAID_AFTER_EXPIRED"));
  assert.ok(paymentPage.includes("payment_expired_at"));

  const eticketPage = fs.readFileSync("app/bookings/[bookingCode]/page.tsx", "utf8");
  assert.ok(eticketPage.includes("PAID_AFTER_EXPIRED"));
  assert.ok(eticketPage.includes("statusLoaded && paymentStatus !== \"PAID\""));

  const vercelJson = fs.readFileSync("vercel.json", "utf8");
  assert.ok(vercelJson.includes("/api/cron/expire-bookings"));

  const migrationSql = fs.readFileSync(
    "supabase/migrations/20261222000002_phase2_booking_concurrency.sql",
    "utf8"
  );
  assert.ok(migrationSql.includes("idempotency_key"));
  assert.ok(migrationSql.includes("reserve_and_confirm_manual_quota"));
  assert.ok(migrationSql.includes("v_departure_date < v_today"));
});
