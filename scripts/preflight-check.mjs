import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(filename) {
  const fullPath = path.join(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return {};
  const out = {};
  for (const rawLine of fs.readFileSync(fullPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const k = line.slice(0, eqIdx).trim();
    const v = line.slice(eqIdx + 1).trim();
    out[k] = v;
  }
  return out;
}

async function main() {
  const fileEnv = loadEnvFile(".env.local");
  const env = { ...fileEnv, ...process.env };

  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok, detail });

  const serviceRole = env.SUPABASE_SERVICE_ROLE_KEY || "";
  add(
    "SUPABASE_SERVICE_ROLE_KEY",
    Boolean(serviceRole && serviceRole !== "your-service-role-key" && serviceRole.length > 20),
    serviceRole === "your-service-role-key" || !serviceRole
      ? "Masih placeholder / kosong"
      : "Terkonfigurasi"
  );

  const paymentProvider = (env.PAYMENT_PROVIDER || "mock").toLowerCase();
  add(
    "PAYMENT_PROVIDER",
    paymentProvider === "tripay" || paymentProvider === "manual_transfer",
    `Saat ini: ${paymentProvider} (wajib tripay / manual_transfer di production)`
  );

  const hasTripayKeys = Boolean(
    env.TRIPAY_API_KEY &&
      env.TRIPAY_PRIVATE_KEY &&
      env.TRIPAY_MERCHANT_CODE &&
      !env.TRIPAY_API_KEY.startsWith("demo_")
  );
  add(
    "TRIPAY_CREDENTIALS",
    hasTripayKeys,
    hasTripayKeys
      ? `Terkonfigurasi (${env.TRIPAY_ENV || "sandbox"})`
      : "TRIPAY_API_KEY / TRIPAY_PRIVATE_KEY / TRIPAY_MERCHANT_CODE belum diisi"
  );

  const pdpKey = env.PDP_ENCRYPTION_KEY || "";
  add(
    "PDP_ENCRYPTION_KEY",
    pdpKey.length >= 32,
    pdpKey ? `Panjang ${pdpKey.length} karakter (disarankan >= 32)` : "Belum diset"
  );

  const bookingSecret = env.BOOKING_ACCESS_SECRET || "";
  add(
    "BOOKING_ACCESS_SECRET",
    bookingSecret.length >= 32 && !bookingSecret.startsWith("replace-with-"),
    bookingSecret && !bookingSecret.startsWith("replace-with-")
      ? `Panjang ${bookingSecret.length} karakter`
      : "Belum diset (fallback sementara ke PDP_ENCRYPTION_KEY)"
  );

  add(
    "CRON_SECRET",
    Boolean(env.CRON_SECRET && env.CRON_SECRET.length >= 16),
    env.CRON_SECRET ? "Terkonfigurasi" : "Belum diset"
  );

  const csWa = (env.NEXT_PUBLIC_CS_WHATSAPP || "6285184709553").replace(/\D/g, "");
  add(
    "NEXT_PUBLIC_CS_WHATSAPP",
    Boolean(csWa && csWa !== "6281234567890"),
    csWa && csWa !== "6281234567890"
      ? `Terkonfigurasi (+${csWa})`
      : "Masih default contoh (6281234567890) - isi nomor WA CS resmi Nusabook"
  );

  const appUrl = env.NEXT_PUBLIC_APP_URL || "";
  add(
    "NEXT_PUBLIC_APP_URL",
    Boolean(appUrl && appUrl.startsWith("https://")),
    appUrl || "Belum diset (fallback: https://nusabook.id)"
  );

  let dbSummary = "Tidak terhubung";
  let dbOk = false;
  if (env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    try {
      const client = createClient(
        env.NEXT_PUBLIC_SUPABASE_URL,
        serviceRole && serviceRole !== "your-service-role-key"
          ? serviceRole
          : env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      );
      const todayJakarta = new Date(Date.now() + 7 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      const { data, error } = await client
        .from("trip_schedules")
        .select("id, departure_date, status, total_quota, reserved_quota, booked_quota")
        .eq("status", "OPEN")
        .gte("departure_date", todayJakarta);

      if (error) {
        dbSummary = `Error query Supabase: ${error.message}`;
      } else {
        const count = Array.isArray(data) ? data.length : 0;
        dbOk = count > 0;
        dbSummary =
          count > 0
            ? `${count} jadwal OPEN aktif (>= ${todayJakarta})`
            : `0 jadwal OPEN bertanggal >= ${todayJakarta} (jalankan supabase/seed_live_qris_test.sql untuk uji live)`;
      }
    } catch (err) {
      dbSummary = `Gagal konek Supabase: ${err.message}`;
    }
  }
  add("LIVE_OPEN_SCHEDULES", dbOk, dbSummary);

  console.log("\n=== Nusabook Pre-Launch Deployment Check ===\n");
  let passedCount = 0;
  for (const c of checks) {
    const icon = c.ok ? "[READY]" : "[ACTION NEEDED]";
    if (c.ok) passedCount++;
    console.log(`${icon.padEnd(16)} ${c.name.padEnd(28)} -> ${c.detail}`);
  }
  console.log(`\nSummary: ${passedCount}/${checks.length} checks ready for production.\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
