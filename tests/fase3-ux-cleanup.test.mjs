import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("Fase 3 Mobile Admin Shell: responsive drawer replaces always-visible fixed sidebar", () => {
  const adminShell = fs.readFileSync("components/admin/admin-shell.tsx", "utf8");
  assert.match(adminShell, /lg:translate-x-0/);
  assert.match(adminShell, /mobileMenuOpen/);
  assert.match(adminShell, /"kyc"/);
  assert.match(adminShell, /"transactions"/);
  assert.match(adminShell, /"payout"/);
  assert.match(adminShell, /"audit"/);

  const adminLayout = fs.readFileSync("app/(admin)/layout.tsx", "utf8");
  assert.match(adminLayout, /AdminShell/);
});

test("Fase 3 Dead Code & External Asset Cleanup: no MOCK_* arrays or aida URLs remain in production UI/APIs", () => {
  const files = [
    "app/api/financials/export/route.ts",
    "app/api/manifest/export/route.ts",
    "app/api/manifest/[scheduleId]/pdf/route.ts",
    "app/(storefront)/[slug]/booking/page.tsx",
    "app/bookings/[bookingCode]/payment/page.tsx",
    "app/bookings/[bookingCode]/page.tsx",
  ];
  for (const rel of files) {
    const content = fs.readFileSync(rel, "utf8");
    assert.doesNotMatch(
      content,
      /MOCK_FINANCIAL_ROWS|MOCK_CSV_PASSENGERS|MOCK_PRINT_PASSENGERS|lh3\.googleusercontent\.com\/aida/,
      `Leftover mock or external aida URL found in ${rel}`
    );
  }
});

test("Fase 3 UX & N+1 Query Hardening: Explore date/facility filters, loading state, URL check, and lean admin agents query", () => {
  const explore = fs.readFileSync("app/explore/page.tsx", "utf8");
  assert.match(explore, /selectedFacilities/);
  assert.match(explore, /departureDateRaw/);

  const pkgForm = fs.readFileSync("components/dashboard/package-form.tsx", "utf8");
  assert.match(pkgForm, /parsedThumb\.protocol !== "https:"/);

  const agentsApi = fs.readFileSync("app/api/admin/agents/route.ts", "utf8");
  assert.match(agentsApi, /packageCounts/);
  assert.match(agentsApi, /bookingCounts/);

  const registerPage = fs.readFileSync("app/(auth)/register/page.tsx", "utf8");
  assert.doesNotMatch(registerPage, /cust-\$\{Date\.now\(\)\}/);
});
