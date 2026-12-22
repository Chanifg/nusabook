import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  getDefaultPlatformSettings,
  toPublicPaymentConfig,
  validatePlatformSettingsInput,
} from "../lib/platform/settings.ts";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

test("Platform Settings Migration & Bucket: platform_settings table and platform-assets bucket exist", () => {
  const mig = "supabase/migrations/20261222000002_platform_settings.sql";
  assert.equal(exists(mig), true);
  const sql = read(mig);
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS platform_settings"));
  assert.ok(sql.includes("platform-assets"));
});

test("Platform Settings Validation: enforces fee bounds, TTL bounds, and active bank account on manual_transfer", () => {
  assert.equal(validatePlatformSettingsInput({ platformFeePercent: 2, bookingTtlMinutes: 20 }).valid, true);
  assert.equal(validatePlatformSettingsInput({ platformFeePercent: -1 }).valid, false);
  assert.equal(validatePlatformSettingsInput({ platformFeePercent: 50 }).valid, false);
  assert.equal(validatePlatformSettingsInput({ bookingTtlMinutes: 2 }).valid, false);
  assert.equal(
    validatePlatformSettingsInput({
      paymentMode: "manual_transfer",
      bankAccounts: [{ id: "1", bankName: "BCA", accountNumber: "123", accountName: "PT", isActive: false }],
    }).valid,
    false
  );
});

test("Platform Settings Public Projection: strips admin alert fields and returns only active bank accounts", () => {
  const defaults = getDefaultPlatformSettings();
  defaults.adminAlertWhatsapp = "08111111111";
  defaults.adminAlertEmail = "secret-admin@nusabook.id";
  const pub = toPublicPaymentConfig(defaults);

  assert.equal("adminAlertWhatsapp" in pub, false);
  assert.equal("adminAlertEmail" in pub, false);
  assert.ok(pub.banks.every((b) => b.isActive));
});

test("Platform Settings APIs & Admin UI: endpoints and 4-section panel are wired", () => {
  assert.equal(exists("app/api/platform/payment-config/route.ts"), true);
  assert.equal(exists("app/api/admin/settings/route.ts"), true);
  assert.equal(exists("app/api/admin/settings/qris-upload/route.ts"), true);
  assert.equal(exists("components/admin/platform-settings-panel.tsx"), true);

  const adminSettingsApi = read("app/api/admin/settings/route.ts");
  assert.ok(adminSettingsApi.includes("requireSuperAdmin"));

  const qrisApi = read("app/api/admin/settings/qris-upload/route.ts");
  assert.ok(qrisApi.includes("requireSuperAdmin"));
  assert.ok(qrisApi.includes("platform-assets"));

  const paymentPage = read("app/bookings/[bookingCode]/payment/page.tsx");
  assert.ok(paymentPage.includes("/api/platform/payment-config"));
});
