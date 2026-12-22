import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const EXPECTED_TRIP_IMAGES = [
  "borobudur-merapi.jpg",
  "bromo-sunrise.jpg",
  "derawan-maratua.jpg",
  "dieng-sikunir.jpg",
  "karimunjawa-snorkeling.jpg",
  "kawah-ijen-bluefire.jpg",
  "labuan-bajo-padar.jpg",
  "merapi-jeep-lava.jpg",
  "nusa-penida-kelingking.jpg",
  "ubud-tegalalang.jpg",
];

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

test("Local trip images in public/images/trips exist, are valid JPEGs, and are non-empty", () => {
  for (const file of EXPECTED_TRIP_IMAGES) {
    const fullPath = path.join("public/images/trips", file);
    assert.equal(fs.existsSync(fullPath), true, `${fullPath} harus tersedia`);
    const buf = fs.readFileSync(fullPath);
    assert.ok(buf.length > 10_000, `${fullPath} harus lebih besar dari 10 KB`);
    assert.equal(buf[0], 0xff, `${fullPath} harus berformat JPEG (byte 0 = 0xFF)`);
    assert.equal(buf[1], 0xd8, `${fullPath} harus berformat JPEG (byte 1 = 0xD8)`);
  }
});

test("Codebase app/, components/, lib/ contain zero Unsplash, AIDA placeholder URLs, Lorem ipsum, or 081234567890", () => {
  const files = [
    ...walkFiles("app"),
    ...walkFiles("components"),
    ...walkFiles("lib"),
  ].filter((f) => /\.(ts|tsx|js|jsx|mjs)$/.test(f));

  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(src, /images\.unsplash\.com/, `${file} masih memuat URL Unsplash`);
    assert.doesNotMatch(src, /lh3\.googleusercontent\.com\/aida/, `${file} masih memuat URL Google AIDA`);
    assert.doesNotMatch(src, /via\.placeholder\.com|picsum\.photos/i, `${file} masih memuat placeholder image`);
    assert.doesNotMatch(src, /Lorem\s+ipsum/i, `${file} masih memuat Lorem ipsum`);
    assert.doesNotMatch(src, /081234567890/, `${file} masih memuat nomor HP dummy 081234567890`);
    assert.doesNotMatch(src, /example\.com|john\s+doe|jane\s+doe|test\s+user/i, `${file} masih memuat teks dummy`);
    assert.doesNotMatch(src, /href=["']#["']/, `${file} masih memiliki link mati href="#"`);
  }

  const catalogSrc = fs.readFileSync("lib/catalog-data.ts", "utf8");
  assert.doesNotMatch(catalogSrc, /2026-10-|2026-11-/, "lib/catalog-data.ts tidak boleh memakai tanggal jadwal yang sudah lewat");
});

test("Indonesian DB seeder and reviews/FAQs migration define realistic packages, reviews, FAQs, and test accounts", () => {
  const mig = fs.readFileSync("supabase/migrations/20261222000007_reviews_faqs_and_gallery.sql", "utf8");
  assert.match(mig, /CREATE TABLE IF NOT EXISTS trip_reviews/);
  assert.match(mig, /CREATE TABLE IF NOT EXISTS trip_faqs/);

  const seed = fs.readFileSync("supabase/seed.sql", "utf8");
  assert.doesNotMatch(seed, /images\.unsplash\.com/);
  assert.doesNotMatch(seed, /081234567890/);
  assert.match(seed, /admin@nusabook\.id/);
  assert.match(seed, /nadia\.kusuma@nusabook-demo\.id/);
  assert.match(seed, /bagus\.setiawan@nusabook-demo\.id/);
  assert.match(seed, /INSERT INTO trip_reviews/);
  assert.match(seed, /INSERT INTO trip_faqs/);
  assert.match(seed, /\/images\/trips\/labuan-bajo-padar\.jpg/);
  assert.match(seed, /\/images\/trips\/bromo-sunrise\.jpg/);
  assert.match(seed, /\/images\/trips\/nusa-penida-kelingking\.jpg/);
  assert.match(seed, /\/images\/trips\/ubud-tegalalang\.jpg/);
});
