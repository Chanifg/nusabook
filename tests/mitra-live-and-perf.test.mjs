import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

test("Mitra Perf: getBackofficeContext uses React cache and Promise.all, and dashboard loading skeleton exists", () => {
  assert.equal(exists("lib/backoffice/context.ts"), true, "lib/backoffice/context.ts must exist");
  assert.equal(exists("app/(backoffice)/dashboard/loading.tsx"), true, "dashboard/loading.tsx must exist");

  const ctxSrc = read("lib/backoffice/context.ts");
  assert.ok(ctxSrc.includes("cache("), "getBackofficeContext must use React cache()");
  assert.ok(ctxSrc.includes("Promise.all"), "getBackofficeContext must parallelize profiles and travel_agents queries");

  const layoutSrc = read("app/(backoffice)/layout.tsx");
  assert.ok(layoutSrc.includes("getBackofficeContext"), "BackofficeLayout must use getBackofficeContext");
});

test("Mitra Dashboard: zero hardcoded fallback rows, verification banner, and ManualBookingTrigger wired", () => {
  const dashSrc = read("app/(backoffice)/dashboard/page.tsx");
  assert.ok(dashSrc.includes("getBackofficeContext"), "Dashboard page must use getBackofficeContext");
  assert.ok(dashSrc.includes("Promise.all"), "Dashboard page must parallelize queries");
  assert.ok(dashSrc.includes("ManualBookingTrigger"), "Dashboard page must render ManualBookingTrigger");
  assert.ok(!dashSrc.includes("Anindya Paramitha"), "Dashboard page must not contain mock Anindya Paramitha fallback");
  assert.ok(!dashSrc.includes("NB-BTM-20261018-0842"), "Dashboard page must not contain mock booking code fallback");
  assert.ok(!dashSrc.includes("152445000"), "Dashboard page must not contain hardcoded Rp 152.445.000 mock fallback");
  assert.ok(!dashSrc.includes("3048900"), "Dashboard page must not contain hardcoded Rp 3.048.900 mock fallback");
  assert.ok(!dashSrc.includes("149396100"), "Dashboard page must not contain hardcoded Rp 149.396.100 mock fallback");
  assert.ok(!dashSrc.includes("Mas Dimas Raharjo"), "Dashboard page must not contain hardcoded checklist mock");

  const shellSrc = read("components/dashboard/dashboard-shell.tsx");
  assert.ok(shellSrc.includes("Menunggu Verifikasi Super Admin"), "DashboardShell must show verification banner for unverified partners");

  const headerSrc = read("components/dashboard/header.tsx");
  assert.ok(!headerSrc.includes("42.850.000"), "Header must not show hardcoded mock Rp 42.850.000 balance");
});

test("Mitra Escrow: live Supabase data and POST /api/payouts/request endpoint", () => {
  assert.equal(exists("app/api/payouts/request/route.ts"), true, "POST /api/payouts/request must exist");
  const apiSrc = read("app/api/payouts/request/route.ts");
  assert.ok(apiSrc.includes("agent_payouts"), "Payout request API must insert into agent_payouts");

  const escrowPageSrc = read("app/(backoffice)/dashboard/escrow/page.tsx");
  assert.ok(escrowPageSrc.includes("getBackofficeContext"), "Escrow page must use getBackofficeContext");
  assert.ok(!escrowPageSrc.includes("Pesona Merapi Tour & Travel"), "Escrow page must not hardcode Pesona Merapi");

  const escrowViewSrc = read("components/dashboard/escrow-view.tsx");
  assert.ok(!escrowViewSrc.includes("INITIAL_PAYOUTS"), "EscrowView must not use mock INITIAL_PAYOUTS");
  assert.ok(escrowViewSrc.includes("/api/payouts/request"), "EscrowView must call POST /api/payouts/request");
});

test("Mitra Manifest & Profile: zero mock passengers and zero dummy profile defaults", () => {
  const manifestSrc = read("app/(backoffice)/dashboard/schedules/[id]/manifest/page.tsx");
  assert.ok(manifestSrc.includes("getBackofficeContext"), "Manifest page must use getBackofficeContext");
  assert.ok(!manifestSrc.includes("MOCK_PASSENGERS"), "Manifest page must not use MOCK_PASSENGERS");
  assert.ok(!manifestSrc.includes("Nusantara Tour & Travel"), "Manifest page must not hardcode Nusantara Tour & Travel");

  const profileSrc = read("components/dashboard/profile-form.tsx");
  assert.ok(!profileSrc.includes("Bambang Pamungkas"), "ProfileForm must not default to Bambang Pamungkas");
  assert.ok(!profileSrc.includes("8291038491"), "ProfileForm must not default to dummy bank account");
});

test("Mitra Backoffice: zero mock metrics across dashboard, packages, and schedules", () => {
  const dashSrc = read("app/(backoffice)/dashboard/page.tsx");
  assert.ok(!dashSrc.includes("1.420"), "Dashboard must not hardcode 1.420 storefront sessions");
  assert.ok(!dashSrc.includes("6.8%"), "Dashboard must not hardcode 6.8% conversion");
  assert.ok(!dashSrc.includes("248 Ulasan"), "Dashboard must not hardcode 248 Ulasan");
  assert.ok(!dashSrc.includes("HiAce + Jeep Standby"), "Dashboard must not hardcode armada");
  assert.ok(!dashSrc.includes("Mas Dimas"), "Dashboard must not hardcode Tour Leader");
  assert.ok(!dashSrc.includes("82% alokasi"), "Dashboard must not hardcode 82% escrow split");

  const pkgSrc = read("components/dashboard/packages-list.tsx");
  assert.ok(!pkgSrc.includes("Open Trip Bromo Sunrise"), "PackagesList must not hardcode Bromo fallback");
  assert.ok(!pkgSrc.includes("Rp 111,6 Jt"), "PackagesList must not hardcode GMV");
  assert.ok(!pkgSrc.includes("248 Pax"), "PackagesList must not hardcode 248 Pax");
  assert.ok(!pkgSrc.includes("Benchmark Industri"), "PackagesList must not hardcode benchmark");
  assert.ok(!pkgSrc.includes("pesona-merapi"), "PackagesList must not default to pesona-merapi");

  const schSrc = read("components/dashboard/schedules-list.tsx");
  assert.ok(!schSrc.includes("totalSeats > 0 ? totalSeats : 420"), "SchedulesList must not fallback to 420 seats");
  assert.ok(!schSrc.includes("bookedSeats > 0 ? bookedSeats : 374"), "SchedulesList must not fallback to 374 booked");
  assert.ok(!schSrc.includes("reservedSeats > 0 ? reservedSeats : 12"), "SchedulesList must not fallback to 12 reserved");
  assert.ok(!schSrc.includes("TERCAPAI 106%"), "SchedulesList must not hardcode TERCAPAI 106%");
  assert.ok(!schSrc.includes("3 detik lalu"), "SchedulesList must not hardcode fake heartbeat");
  assert.ok(!schSrc.includes("14:20"), "SchedulesList must not hardcode 14:20 hold TTL");
});

test("Logout Relocation: moved from sidebar to header profile dropdown and profile/settings page for Mitra & Super Admin", () => {
  const mitraSidebar = read("components/dashboard/sidebar.tsx");
  assert.ok(!mitraSidebar.includes("Keluar Akun"), "Mitra sidebar must not contain Keluar Akun button");

  const mitraHeader = read("components/dashboard/header.tsx");
  assert.ok(mitraHeader.includes("Keluar Akun"), "Mitra header profile dropdown must contain Keluar Akun");
  assert.ok(mitraHeader.includes('aria-haspopup="menu"'), "Mitra header profile dropdown must have accessible menu semantics");

  const mitraProfile = read("components/dashboard/profile-form.tsx");
  assert.ok(mitraProfile.includes("Keluar Akun"), "Mitra profile page must contain Keluar Akun action");

  const adminShell = read("components/admin/admin-shell.tsx");
  const asideEnd = adminShell.indexOf("</aside>");
  assert.ok(asideEnd > 0, "AdminShell must have an aside sidebar");
  assert.ok(
    !adminShell.slice(0, asideEnd).includes("Keluar dari Console"),
    "Super Admin sidebar must not contain Keluar dari Console button"
  );
  assert.ok(
    adminShell.slice(asideEnd).includes("Keluar dari Console"),
    "Super Admin header profile dropdown must contain Keluar dari Console"
  );

  const adminSettings = read("components/admin/platform-settings-panel.tsx");
  assert.ok(
    adminSettings.includes("Keluar dari Console"),
    "Super Admin settings panel must contain Keluar dari Console action"
  );
});
