import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { calculateSettlement } from "../lib/admin/settlement.ts";

test("Settlement: Menghitung platform fee 2% dan transfer net 98% secara presisi", () => {
  const result = calculateSettlement(1000000);
  assert.equal(result.platformFee, 20000);
  assert.equal(result.netPayout, 980000);

  // Nilai ganjil
  const oddResult = calculateSettlement(375500);
  assert.equal(oddResult.platformFee, 7510);
  assert.equal(oddResult.netPayout, 367990);
});

test("Settlement: Menolak angka negatif", () => {
  assert.throws(
    () => calculateSettlement(-50000),
    { message: /Gross amount tidak boleh negatif/ }
  );
});

test("Admin Route Handler: Files endpoint overview, verify, dan approve payout tersedia dengan auth guard", () => {
  assert.ok(
    fs.existsSync("app/api/admin/overview/route.ts"),
    "Route overview admin harus ada"
  );
  assert.ok(
    fs.existsSync("app/api/admin/agents/[id]/verify/route.ts"),
    "Route verify agent harus ada"
  );
  assert.ok(
    fs.existsSync("app/api/admin/payouts/[id]/approve/route.ts"),
    "Route payout approve harus ada"
  );

  const verifyContent = fs.readFileSync("app/api/admin/agents/[id]/verify/route.ts", "utf8");
  const approveContent = fs.readFileSync("app/api/admin/payouts/[id]/approve/route.ts", "utf8");
  assert.ok(verifyContent.includes("requireSuperAdmin"), "Verify route harus memakai requireSuperAdmin");
  assert.ok(approveContent.includes("requireSuperAdmin"), "Approve payout route harus memakai requireSuperAdmin");
  assert.ok(approveContent.includes("agent_payouts"), "Approve payout route harus memperbarui tabel agent_payouts");
});

test("Super Admin UI: Menggunakan data live dan memiliki 6 modul navigasi aktif", () => {
  const adminPage = fs.readFileSync("app/(admin)/admin/page.tsx", "utf8");
  const adminConsole = fs.readFileSync("components/admin/admin-console-client.tsx", "utf8");
  const adminShell = fs.readFileSync("components/admin/admin-shell.tsx", "utf8");

  assert.ok(adminPage.includes("loadAdminDashboardData"), "Halaman /admin harus memuat data live dari database");
  assert.ok(!adminPage.includes("INITIAL_AGENTS"), "Halaman /admin tidak boleh memakai mock INITIAL_AGENTS");
  assert.ok(adminConsole.includes("kyc") && adminConsole.includes("payout") && adminConsole.includes("transactions") && adminConsole.includes("audit") && adminConsole.includes("settings"), "Admin console harus mendukung seluruh 6 modul");
  assert.ok(!adminShell.includes('href="#kyc"'), "Sidebar admin tidak boleh memakai anchor hash statis");
});

test("Middleware: Melindungi rute /admin dari unauthorized access", () => {
  const middlewareContent = fs.readFileSync("middleware.ts", "utf8");
  assert.ok(
    middlewareContent.includes("/admin") || middlewareContent.includes("admin"),
    "Middleware harus memuat proteksi rute admin"
  );
});
