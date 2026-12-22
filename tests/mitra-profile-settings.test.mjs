import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

test("Mitra Profile Migration: adds cancellation_policy on travel_agents and agent-assets bucket", () => {
  const migPath = "supabase/migrations/20261222000004_mitra_profile_assets_and_policy.sql";
  assert.equal(exists(migPath), true, "Migration 20261222000004 must exist");
  const sql = read(migPath);
  assert.ok(sql.includes("travel_agents"), "Migration must alter travel_agents");
  assert.ok(sql.includes("cancellation_policy"), "Migration must add cancellation_policy column");
  assert.ok(sql.includes("agent-assets"), "Migration must create agent-assets bucket");
});

test("Mitra Profile Media Upload API: validates auth, kind, MIME type, and 2MB limit", () => {
  const routePath = "app/api/dashboard/profile/upload-media/route.ts";
  assert.equal(exists(routePath), true, "POST /api/dashboard/profile/upload-media must exist");
  const src = read(routePath);
  assert.ok(src.includes("auth.getUser"), "Upload route must verify authenticated user");
  assert.ok(src.includes("ALLOWED_KINDS"), "Upload route must restrict kind to logo/banner");
  assert.ok(src.includes("ALLOWED_MIME_TYPES"), "Upload route must validate MIME types");
  assert.ok(src.includes("2 * 1024 * 1024"), "Upload route must enforce 2MB max file size");
  assert.ok(src.includes('"agent-assets"'), "Upload route must store files in agent-assets bucket");
});

test("Mitra Profile Form: 4 functional tabs, dynamic verification, media upload, password update, and refund persistence", () => {
  const src = read("components/dashboard/profile-form.tsx");

  // 4 functional tabs
  assert.ok(src.includes('activeTab === "identitas"'), "Identitas tab must conditionally render");
  assert.ok(src.includes('activeTab === "branding"'), "Branding tab must conditionally render");
  assert.ok(src.includes('activeTab === "escrow"'), "Escrow tab must conditionally render");
  assert.ok(src.includes('activeTab === "akun"'), "Akun tab must conditionally render");

  // Zero hardcoded internal codes or fake verification claims
  assert.ok(!src.includes("REQ-FUNC-PROF-01"), "Must not leak internal requirement code REQ-FUNC-PROF-01");
  assert.ok(!src.includes("OSS Kemenparekraf"), "Must not hardcode OSS Kemenparekraf claim");
  assert.ok(!src.includes("Safe Vault™"), "Must not contain hardcoded Safe Vault™ copy");

  // New features wired
  assert.ok(src.includes("/api/dashboard/profile/upload-media"), "Must wire logo/banner upload endpoint");
  assert.ok(src.includes("cancellation_policy:"), "Must persist cancellation_policy on travel_agents update");
  assert.ok(src.includes("is_active:"), "Must persist is_active storefront status");
  assert.ok(src.includes("supabase.auth.updateUser"), "Must support password change via Supabase Auth");
  assert.ok(src.includes("navigator.clipboard.writeText"), "Must support copying storefront link");
});

test("Mitra Package Banner Upload: uses file upload endpoint instead of raw URL input", () => {
  const routePath = "app/api/dashboard/packages/upload-banner/route.ts";
  assert.equal(exists(routePath), true, "POST /api/dashboard/packages/upload-banner must exist");
  const routeSrc = read(routePath);
  assert.ok(routeSrc.includes("auth.getUser"), "Banner upload route must verify authenticated user");
  assert.ok(routeSrc.includes("ALLOWED_MIME_TYPES"), "Banner upload route must validate MIME types");
  assert.ok(routeSrc.includes('"agent-assets"'), "Banner upload route must upload to agent-assets bucket");

  const pkgFormSrc = read("components/dashboard/package-form.tsx");
  assert.ok(
    pkgFormSrc.includes("/api/dashboard/packages/upload-banner"),
    "PackageForm must upload banner via /api/dashboard/packages/upload-banner"
  );
  assert.ok(
    pkgFormSrc.includes('type="file"'),
    "PackageForm must provide a file upload input for package banner"
  );
  assert.ok(
    !pkgFormSrc.includes('placeholder="https://..."'),
    "PackageForm must not ask mitra to paste a raw banner URL"
  );
});
