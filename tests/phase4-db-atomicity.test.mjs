import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function read(relPath) {
  return fs.readFileSync(path.join(root, relPath), "utf8");
}

test("Migration 20261222000003 defines payments, e_tickets, payment_logs, soft delete, constraints, and atomic RPCs", () => {
  const sql = read(
    "supabase/migrations/20261222000003_atomic_payments_tickets_logs_softdelete.sql"
  );

  // Soft delete & ON DELETE RESTRICT
  assert.match(sql, /ALTER TABLE\s+tour_packages[\s\S]*ADD COLUMN IF NOT EXISTS deleted_at/i);
  assert.match(sql, /ALTER TABLE\s+trip_schedules[\s\S]*ADD COLUMN IF NOT EXISTS deleted_at/i);
  assert.match(sql, /ON DELETE RESTRICT/i);

  // Unique constraints on order_code, payment_reference/external_id, ticket_code
  assert.match(sql, /order_code/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS payments/i);
  assert.match(sql, /external_id\s+(TEXT|VARCHAR\(\d+\))\s+UNIQUE\s+NOT\s+NULL/i);
  assert.match(sql, /payment_reference\s+(TEXT|VARCHAR\(\d+\))\s+UNIQUE/i);
  assert.match(sql, /amount\s+BIGINT\s+NOT NULL/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS e_tickets/i);
  assert.match(sql, /ticket_code\s+(TEXT|VARCHAR\(\d+\))\s+UNIQUE\s+NOT\s+NULL/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS payment_logs/i);
  assert.match(sql, /raw_payload\s+JSONB/i);

  // Atomic transaction RPCs with row locking
  assert.match(sql, /CREATE OR REPLACE FUNCTION create_booking_with_payment_atomic/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION settle_qris_payment_atomic/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION expire_booking_atomic/i);
  assert.match(sql, /FOR UPDATE/i);
});

test("Migration ordering fix and master vs demo seed separation exist", () => {
  const orderedSql = read(
    "supabase/migrations/20261222000004_customer_accounts_ordered.sql"
  );
  const earlySql = read("supabase/migrations/0003_customer_accounts.sql");
  const migSeed = read("supabase/migrations/20260928000004_seed_data.sql");
  const masterSeed = read("supabase/seeds/01_master_data.sql");
  const demoSeed = read("supabase/seeds/02_demo_testing.sql");

  assert.match(orderedSql, /saved_passengers/i);
  assert.match(earlySql, /IF EXISTS/i);
  assert.doesNotMatch(migSeed, /INSERT INTO travel_agents/i);
  assert.match(masterSeed, /auth\.users|travel_agents|Master Data/i);
  assert.match(demoSeed, /Pesona Merapi|Sunrise Lava Tour Merapi/i);
});

test("Runtime transactional routes and pages do not use bookingStore or mock catalog arrays", () => {
  const filesToCheck = [
    "app/api/bookings/route.ts",
    "app/api/bookings/[bookingCode]/route.ts",
    "app/api/bookings/manual/route.ts",
    "app/api/webhooks/payment/route.ts",
    "app/api/qris/image/route.ts",
    "app/api/packages/quota/route.ts",
    "app/api/admin/bookings/flagged/route.ts",
    "app/api/admin/bookings/[bookingCode]/resolve/route.ts",
    "app/api/admin/agents/route.ts",
    "lib/bookings/expiration.ts",
    "lib/payment/pricing.ts",
    "app/explore/page.tsx",
    "app/(admin)/admin/page.tsx",
    "app/account/page.tsx",
    "app/(storefront)/[slug]/booking/page.tsx",
    "app/bookings/[bookingCode]/payment/page.tsx",
    "app/bookings/[bookingCode]/page.tsx",
  ];

  for (const rel of filesToCheck) {
    const content = read(rel);
    assert.doesNotMatch(
      content,
      /bookingStore|CATALOG_PACKAGES|findCatalogPackage|EXPLORE_PACKAGES|INITIAL_AGENTS/,
      `Found legacy mock/memory reference in ${rel}`
    );
  }
});

test("Atomic RPCs are invoked by booking, webhook, and expiration flows", () => {
  const bookingRoute = read("app/api/bookings/route.ts");
  const webhookRoute = read("app/api/webhooks/payment/route.ts");
  const expirationLib = read("lib/bookings/expiration.ts");

  assert.match(bookingRoute, /create_booking_with_payment_atomic/);
  assert.match(webhookRoute, /settle_qris_payment_atomic/);
  assert.match(webhookRoute, /payment_logs/);
  assert.match(expirationLib, /expire_booking_atomic/);
});
