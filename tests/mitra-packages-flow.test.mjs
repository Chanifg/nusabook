import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("Mitra Package Form: 4 functional steps, local/https thumbnail support, initial schedule creation, and zero hardcoded FR badge/price", () => {
  const src = read("components/dashboard/package-form.tsx");

  assert.ok(src.includes("activeStep === 1"), "Step 1 must conditionally render");
  assert.ok(src.includes("activeStep === 2"), "Step 2 must conditionally render");
  assert.ok(src.includes("activeStep === 3"), "Step 3 must conditionally render");
  assert.ok(src.includes("activeStep === 4"), "Step 4 (Jadwal & Harga Awal) must conditionally render");

  assert.ok(!src.includes("Modul FR-5.1"), "Must not leak internal Modul FR-5.1 badge");
  assert.ok(!src.includes("Rp 375.000"), "Preview card must not hardcode Rp 375.000");
  assert.ok(
    src.includes('parsedThumb.hostname === "127.0.0.1"'),
    "Thumbnail validation must allow local Supabase Storage http://127.0.0.1 URLs"
  );
  assert.ok(
    src.includes('supabase.from("trip_schedules").insert'),
    "PackageForm must insert initial schedule into trip_schedules when enabled"
  );
  assert.ok(
    src.includes('code === "23505"'),
    "PackageForm must handle duplicate slug conflict gracefully"
  );
});

test("Mitra Packages & Schedules Flow: active schedule warning, deep-link ?packageId filter, and cached backoffice context", () => {
  const listSrc = read("components/dashboard/packages-list.tsx");
  assert.ok(
    listSrc.includes("Perlu jadwal agar tayang"),
    "PackagesList must warn when a published package has 0 upcoming schedules"
  );
  assert.ok(
    listSrc.includes("/dashboard/schedules?packageId=${pkg.id}"),
    "PackagesList must deep-link Jadwal button to /dashboard/schedules?packageId=<id>"
  );

  const schedPageSrc = read("app/(backoffice)/dashboard/schedules/page.tsx");
  assert.ok(
    schedPageSrc.includes("initialPackageFilter"),
    "SchedulesPage must pass initialPackageFilter from searchParams.packageId"
  );

  const schedListSrc = read("components/dashboard/schedules-list.tsx");
  assert.ok(
    schedListSrc.includes("initialPackageFilter"),
    "SchedulesList must accept and apply initialPackageFilter"
  );

  const newPkgSrc = read("app/(backoffice)/dashboard/packages/new/page.tsx");
  const editPkgSrc = read("app/(backoffice)/dashboard/packages/[id]/edit/page.tsx");
  assert.ok(newPkgSrc.includes("getBackofficeContext"), "NewPackagePage must use getBackofficeContext");
  assert.ok(editPkgSrc.includes("getBackofficeContext"), "EditPackagePage must use getBackofficeContext");
});
