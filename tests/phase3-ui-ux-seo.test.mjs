import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("Phase 3 Mobile QRIS UX: tersedia tombol Simpan/Download QRIS dan API proxy gambar aman", () => {
  assert.ok(fs.existsSync("app/api/qris/image/route.ts"), "Route /api/qris/image harus tersedia");
  const qrisRoute = fs.readFileSync("app/api/qris/image/route.ts", "utf8");
  assert.ok(qrisRoute.includes("ALLOWED_QRIS_HOSTS"), "Proxy QRIS harus membatasi host tujuan");
  assert.ok(qrisRoute.includes("Content-Disposition"), "Proxy QRIS harus mendukung header attachment download");

  const paymentPage = fs.readFileSync("app/bookings/[bookingCode]/payment/page.tsx", "utf8");
  assert.ok(paymentPage.includes("Simpan / Download Gambar QRIS"), "Harus ada tombol simpan gambar QRIS");
  assert.ok(paymentPage.includes("/api/qris/image"), "Gambar QRIS harus memakai endpoint /api/qris/image");
  assert.ok(paymentPage.includes("Saya Sudah Bayar / Cek Status"), "Harus ada tombol cek status manual");
  assert.ok(paymentPage.includes("overflow-x-hidden"), "Halaman bayar harus bebas horizontal overflow");
});

test("Phase 3 Kebersihan Konten: data dummy statis pada halaman booking & payment telah dihapus", () => {
  const bookingPage = fs.readFileSync("app/(storefront)/[slug]/booking/page.tsx", "utf8");
  assert.equal(bookingPage.includes("Bambang Pamungkas"), false, "Booking header tidak boleh memakai nama dummy Bambang Pamungkas");

  const paymentPage = fs.readFileSync("app/bookings/[bookingCode]/payment/page.tsx", "utf8");
  assert.equal(paymentPage.includes("Bambang Pamungkas"), false, "Payment header tidak boleh memakai nama dummy Bambang Pamungkas");
  assert.equal(paymentPage.includes("Budi Santoso"), false, "Payment page tidak boleh memakai rekening dummy Budi Santoso");
  assert.equal(paymentPage.includes("Min, 18 Okt 2026 (00:00 WIB)"), false, "Payment page tidak boleh memakai jadwal statis Bromo");
});

test("Phase 3 Halaman Publik, Error & SEO: 404, error boundary, legal pages, dan metadata tersedia", () => {
  assert.ok(fs.existsSync("app/not-found.tsx"), "Custom 404 page harus ada");
  assert.ok(fs.existsSync("app/error.tsx"), "Custom error boundary harus ada");
  assert.ok(fs.existsSync("app/syarat-ketentuan/page.tsx"), "Halaman Syarat & Ketentuan harus ada");
  assert.ok(fs.existsSync("app/kebijakan-privasi/page.tsx"), "Halaman Kebijakan Privasi harus ada");
  assert.ok(fs.existsSync("app/kebijakan-refund/page.tsx"), "Halaman Kebijakan Refund harus ada");

  const rootLayout = fs.readFileSync("app/layout.tsx", "utf8");
  assert.ok(rootLayout.includes("metadataBase"), "Root layout harus memiliki metadataBase");
  assert.ok(rootLayout.includes("openGraph"), "Root layout harus memiliki OpenGraph metadata");

  const storefrontSlug = fs.readFileSync("app/(storefront)/[slug]/page.tsx", "utf8");
  assert.ok(storefrontSlug.includes("generateMetadata"), "Etalase mitra harus memiliki generateMetadata");

  const packageDetail = fs.readFileSync("app/(storefront)/[slug]/packages/[packageSlug]/page.tsx", "utf8");
  assert.ok(packageDetail.includes("generateMetadata"), "Detail paket harus memiliki generateMetadata");

  const explorePage = fs.readFileSync("app/explore/page.tsx", "utf8");
  assert.ok(explorePage.includes("/syarat-ketentuan"), "Footer explore harus menautkan Syarat & Ketentuan");
  assert.ok(explorePage.includes("/kebijakan-privasi"), "Footer explore harus menautkan Kebijakan Privasi");
  assert.ok(explorePage.includes("/kebijakan-refund"), "Footer explore harus menautkan Kebijakan Refund");

  assert.ok(fs.existsSync("app/global-error.tsx"), "Global 500 error boundary harus ada");
  const rootPage = fs.readFileSync("app/page.tsx", "utf8");
  assert.ok(rootPage.includes("export const metadata"), "Halaman utama (/) harus mengekspor metadata SEO");
});

test("Phase 3 Kelengkapan Admin Flagging, Checkout Checkbox, Batas QRIS & Bantuan CS", () => {
  assert.ok(fs.existsSync("app/api/admin/bookings/flagged/route.ts"), "API flagged bookings harus ada");
  assert.ok(fs.existsSync("app/api/admin/bookings/[bookingCode]/resolve/route.ts"), "API resolve PAID_AFTER_EXPIRED harus ada");

  const flaggedRoute = fs.readFileSync("app/api/admin/bookings/flagged/route.ts", "utf8");
  assert.ok(flaggedRoute.includes("requireSuperAdmin"), "API flagged bookings harus dijaga requireSuperAdmin");
  assert.ok(flaggedRoute.includes("PAID_AFTER_EXPIRED"), "API flagged bookings harus memfilter PAID_AFTER_EXPIRED");

  const resolveRoute = fs.readFileSync("app/api/admin/bookings/[bookingCode]/resolve/route.ts", "utf8");
  assert.ok(resolveRoute.includes("requireSuperAdmin"), "API resolve harus dijaga requireSuperAdmin");
  assert.ok(resolveRoute.includes("CONFIRM_MANUAL") && resolveRoute.includes("REFUND"));

  const adminConsole = fs.readFileSync("components/admin/admin-console-client.tsx", "utf8");
  assert.ok(adminConsole.includes("PAID_AFTER_EXPIRED"), "Panel admin harus menampilkan antrean PAID_AFTER_EXPIRED");
  assert.ok(adminConsole.includes("handleResolveFlagged"), "Panel admin harus memiliki aksi resolusi refund/konfirmasi");

  const bookingPage = fs.readFileSync("app/(storefront)/[slug]/booking/page.tsx", "utf8");
  assert.ok(bookingPage.includes("agreedToTerms"), "Checkout harus memiliki checkbox persetujuan S&K");
  assert.ok(bookingPage.includes("/syarat-ketentuan"), "Checkout harus menautkan Syarat & Ketentuan");
  assert.ok(bookingPage.includes("10_000_000"), "Checkout harus memvalidasi batas Rp10.000.000 QRIS");
  assert.ok(bookingPage.includes("buildCsWhatsappUrl"), "Checkout harus menggunakan buildCsWhatsappUrl terpusat");

  const siteConfig = fs.readFileSync("lib/config/site.ts", "utf8");
  assert.ok(siteConfig.includes("https://wa.me/"), "Site config harus menyediakan helper WhatsApp CS");
  assert.ok(siteConfig.includes("idnusabook@gmail.com"), "Site config harus memuat email resmi Nusabook");

  const healthRoute = fs.readFileSync("app/api/health/route.ts", "utf8");
  assert.ok(healthRoute.includes("serviceRoleConfigured") && healthRoute.includes("openFutureSchedulesCount"));

  const eticketPage = fs.readFileSync("app/bookings/[bookingCode]/page.tsx", "utf8");
  assert.ok(eticketPage.includes("Bantuan CS"), "Halaman E-Tiket/Invoice harus menyediakan tombol Bantuan CS WhatsApp");
});
