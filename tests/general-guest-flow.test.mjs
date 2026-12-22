import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

test("General Perf 1: Public read Supabase client avoids cookies() and public routes use React cache() + loading skeletons", () => {
  assert.equal(exists("lib/supabase/public.ts"), true, "lib/supabase/public.ts harus tersedia");
  const pubSrc = read("lib/supabase/public.ts");
  assert.ok(pubSrc.includes("createPublicReadClient"), "Harus mengekspor createPublicReadClient");
  assert.equal(pubSrc.includes("next/headers"), false, "Public read client tidak boleh membaca cookies() next/headers");

  assert.equal(exists("lib/catalog-query.ts"), true, "lib/catalog-query.ts harus tersedia");
  assert.equal(exists("app/icon.tsx"), true, "app/icon.tsx harus tersedia agar favicon tidak 404");
  assert.equal(exists("app/(storefront)/[slug]/loading.tsx"), true, "Storefront loading skeleton harus tersedia");
  assert.equal(
    exists("app/(storefront)/[slug]/packages/[packageSlug]/loading.tsx"),
    true,
    "Package detail loading skeleton harus tersedia"
  );
  assert.equal(
    exists("app/(storefront)/[slug]/booking/loading.tsx"),
    true,
    "Booking checkout loading skeleton harus tersedia"
  );
  assert.equal(
    exists("app/bookings/[bookingCode]/loading.tsx"),
    true,
    "Booking status/e-ticket loading skeleton harus tersedia"
  );

  const pkgJson = JSON.parse(read("package.json"));
  assert.ok(
    String(pkgJson.scripts?.dev || "").includes("--turbopack"),
    "Script dev harus mengaktifkan --turbopack untuk kompilasi lokal cepat"
  );

  const detailPage = read("app/(storefront)/[slug]/packages/[packageSlug]/page.tsx");
  assert.ok(detailPage.includes("createPublicReadClient"), "Detail paket publik harus memakai createPublicReadClient");
  assert.ok(detailPage.includes("cache("), "Detail paket harus mendeduplikasi query generateMetadata & Page dengan React cache()");

  const storefrontPage = read("app/(storefront)/[slug]/page.tsx");
  assert.ok(storefrontPage.includes("createPublicReadClient"), "Etalase agen publik harus memakai createPublicReadClient");
  assert.ok(storefrontPage.includes("cache("), "Etalase agen harus mendeduplikasi query generateMetadata & Page dengan React cache()");
});

test("General Perf 2: formatLocalDateKey preserves WIB local calendar date without UTC off-by-one shift", async () => {
  const mod = await import("../lib/catalog-query.ts");
  assert.equal(typeof mod.formatLocalDateKey, "function");
  const localMidnight = new Date(2026, 11, 25, 0, 0, 0);
  assert.equal(mod.formatLocalDateKey(localMidnight), "2026-12-25");
});

test("General Retrieve Booking: normalizePhoneForComparison & POST /api/bookings/retrieve + modal exist without leaked demo codes", async () => {
  assert.equal(exists("app/api/bookings/retrieve/route.ts"), true, "Endpoint /api/bookings/retrieve harus tersedia");
  const retrieveMod = await import("../lib/bookings/retrieve-helper.ts");
  assert.equal(retrieveMod.normalizePhoneDigits("0813-8899-1122"), "6281388991122");
  assert.equal(retrieveMod.normalizePhoneDigits("+62 813 8899 1122"), "6281388991122");
  assert.equal(retrieveMod.normalizePhoneDigits("6281388991122"), "6281388991122");
  assert.equal(
    retrieveMod.matchesBookingContact(
      { customer_email: "Rina.Putri@Nusabook.id", customer_whatsapp: "0813-8899-1122" },
      "rina.putri@nusabook.id"
    ),
    true
  );
  assert.equal(
    retrieveMod.matchesBookingContact(
      { customer_email: "Rina.Putri@Nusabook.id", customer_whatsapp: "+6281388991122" },
      "081388991122"
    ),
    true
  );
  assert.equal(
    retrieveMod.matchesBookingContact(
      { customer_email: "Rina.Putri@Nusabook.id", customer_whatsapp: "+6281388991122" },
      "orang.lain@nusabook.id"
    ),
    false
  );

  assert.equal(
    exists("components/marketplace/booking-retrieve-modal.tsx"),
    true,
    "Komponen BookingRetrieveModal harus tersedia"
  );
  const modalSrc = read("components/marketplace/booking-retrieve-modal.tsx");
  assert.ok(modalSrc.includes("/api/bookings/retrieve"), "Modal harus memanggil /api/bookings/retrieve");
  assert.equal(modalSrc.includes("NSB-20261018-QRVM"), false, "Modal tidak boleh membocorkan tombol kode booking contoh");
});

test("General Home & Explore UX: SSR initialCatalog, clean Traveloka guest navbar, zero dead bell/button, and pax propagation", () => {
  const homeSrc = read("app/page.tsx");
  assert.ok(homeSrc.includes("fetchPublicCatalog"), "Home page harus mem-fetch initialCatalog di server");
  assert.ok(homeSrc.includes("initialCatalog"), "Home page harus meneruskan initialCatalog ke MarketplaceExplorePage");

  const exploreSrc = read("app/explore/page.tsx");
  assert.equal(
    exploreSrc.includes('name="notifications"'),
    false,
    "Tombol lonceng notifikasi mati harus dihapus dari Navbar publik"
  );
  assert.equal(
    exploreSrc.includes("Portal Akses"),
    false,
    "Label membingungkan 'Portal Akses' saat belum login harus diganti tombol Masuk & Daftar"
  );
  assert.ok(exploreSrc.includes('href="/login"'), "Navbar tamu harus memiliki tombol Masuk ke /login");
  assert.ok(exploreSrc.includes('href="/register"'), "Navbar tamu harus memiliki tombol Daftar ke /register");
  assert.ok(exploreSrc.includes("BookingRetrieveModal"), "Navbar harus memakai BookingRetrieveModal terverifikasi");
  assert.ok(exploreSrc.includes("handleSearchSubmit"), "Tombol Cari Kuota harus memiliki handler aktif");
  assert.ok(exploreSrc.includes("formatLocalDateKey"), "Filter kalender harus memakai formatLocalDateKey bebas bug UTC");
  assert.ok(exploreSrc.includes("prefetch={false}"), "Kartu katalog harus mencegah badai auto-prefetch SSR");
  assert.ok(exploreSrc.includes("?pax="), "Link Pesan Sekarang harus meneruskan pilihan jumlah pax ke Detail Paket");
});

test("General 3-Step Flow & Timer Isolation: BookingStepper & CountdownTimer integrated without public demo customer injection", () => {
  assert.equal(exists("components/bookings/booking-stepper.tsx"), true, "BookingStepper harus tersedia");
  assert.equal(exists("components/bookings/countdown-timer.tsx"), true, "CountdownTimer terisolasi harus tersedia");

  const bookingSrc = read("app/(storefront)/[slug]/booking/page.tsx");
  const paymentSrc = read("app/bookings/[bookingCode]/payment/page.tsx");
  const eticketSrc = read("app/bookings/[bookingCode]/page.tsx");

  assert.ok(bookingSrc.includes("BookingStepper"), "Halaman Booking harus menampilkan BookingStepper");
  assert.ok(paymentSrc.includes("BookingStepper"), "Halaman Payment harus menampilkan BookingStepper");
  assert.ok(eticketSrc.includes("BookingStepper"), "Halaman E-Ticket harus menampilkan BookingStepper");

  assert.ok(bookingSrc.includes("CountdownTimer"), "Halaman Booking harus memakai CountdownTimer terisolasi");
  assert.ok(paymentSrc.includes("CountdownTimer"), "Halaman Payment harus memakai CountdownTimer terisolasi");
  assert.equal(
    bookingSrc.includes("handleApplyDemoCustomer"),
    false,
    "Halaman Booking publik tidak boleh menampilkan tombol injeksi akun demo palsu"
  );
});

test("General Catalog 8 Packages: fetchPublicCatalog returns all 8 verified Indonesian packages with open future quotas", async () => {
  const { fetchPublicCatalog } = await import("../lib/catalog-query.ts");
  const res = await fetchPublicCatalog();
  assert.ok(Array.isArray(res.catalog), "catalog harus berupa array");
  assert.ok(res.catalog.length >= 8, `Harus tersedia minimal 8 paket wisata, ditemukan ${res.catalog.length}`);

  const slugs = new Set(res.catalog.map((p) => p.slug));
  for (const expectedSlug of [
    "sunrise-lava-tour-merapi",
    "borobudur-punthuk-setumbu",
    "bromo-sunrise-savana",
    "labuan-bajo-komodo-phinisi",
    "kawah-ijen-blue-fire",
    "karimunjawa-bahari-snorkeling",
    "dieng-golden-sunrise-highlands",
    "derawan-maratua-island-hopping",
  ]) {
    assert.equal(slugs.has(expectedSlug), true, `Paket ${expectedSlug} harus tersedia di katalog`);
  }
  assert.ok(res.scheduleDetails && Object.keys(res.scheduleDetails).length >= 8, "scheduleDetails harus terisi");
});

