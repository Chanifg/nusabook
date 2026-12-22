import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { getSupabasePublicConfig } from "../lib/supabase/config.ts";
import { FonnteWhatsAppProvider } from "../lib/notifications/providers/fonnte-provider.ts";

test("Fase 4 Supabase Config: no hardcoded localhost URL or demo JWT in client/server/middleware", () => {
  const files = [
    "lib/supabase/config.ts",
    "lib/supabase/client.ts",
    "lib/supabase/server.ts",
    "lib/supabase/middleware.ts",
  ];
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(src, /127\.0\.0\.1:54321/);
    assert.doesNotMatch(src, /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9/);
  }

  const serverSrc = fs.readFileSync("lib/supabase/server.ts", "utf8");
  const mwSrc = fs.readFileSync("lib/supabase/middleware.ts", "utf8");
  assert.match(serverSrc, /sameSite:\s*options\?\.sameSite\s*\|\|\s*"lax"/);
  assert.match(serverSrc, /process\.env\.NODE_ENV === "production"/);
  assert.match(mwSrc, /sameSite:\s*options\?\.sameSite\s*\|\|\s*"lax"/);
  assert.match(mwSrc, /process\.env\.NODE_ENV === "production"/);
});

test("Fase 4 Supabase Config runtime: throws in production runtime when env missing, allowed during build phase", () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevPhase = process.env.NEXT_PHASE;

  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "your-anon-key";
    process.env.NODE_ENV = "production";
    delete process.env.NEXT_PHASE;

    assert.throws(() => getSupabasePublicConfig(), /wajib dikonfigurasi/);

    process.env.NEXT_PHASE = "phase-production-build";
    const buildCfg = getSupabasePublicConfig();
    assert.ok(buildCfg.url && buildCfg.anonKey);
  } finally {
    process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
    process.env.NODE_ENV = prevNodeEnv;
    if (prevPhase === undefined) delete process.env.NEXT_PHASE;
    else process.env.NEXT_PHASE = prevPhase;
  }
});

test("Fase 4 Next Config & Cron Hardening: security headers, no-store API cache, bounded cron loop", () => {
  const nextConfig = fs.readFileSync("next.config.ts", "utf8");
  assert.match(nextConfig, /X-Frame-Options/);
  assert.match(nextConfig, /X-Content-Type-Options/);
  assert.match(nextConfig, /Referrer-Policy/);
  assert.match(nextConfig, /Permissions-Policy/);
  assert.match(nextConfig, /Cache-Control.*no-store/);

  const cronRoute = fs.readFileSync("app/api/cron/expire-bookings/route.ts", "utf8");
  assert.match(cronRoute, /CRON_SECRET/);
  assert.match(cronRoute, /timingSafeEqual/);
  assert.match(cronRoute, /Cache-Control.*no-store/);

  const expirationSrc = fs.readFileSync("lib/bookings/expiration.ts", "utf8");
  assert.match(expirationSrc, /\.limit\(100\)/);
  assert.match(expirationSrc, /try\s*\{/);
});

test("Fase 4 Fonnte Provider runtime: omits demo_fonnte_token in production and uses fallback cleanly", async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevToken = process.env.FONNTE_TOKEN;
  let fetchCalled = false;
  let fallbackCalled = false;

  try {
    process.env.NODE_ENV = "production";
    delete process.env.FONNTE_TOKEN;

    const provider = new FonnteWhatsAppProvider({
      fetchFn: async () => {
        fetchCalled = true;
        return new Response("ok", { status: 200 });
      },
      fallbackProvider: {
        send: async () => {
          fallbackCalled = true;
          return { success: true, provider: "email", messageId: "fallback-1" };
        },
      },
      retryDelayMs: 0,
    });

    const result = await provider.send({
      recipient: "6285184709553",
      message: "Test prod guard",
    });

    assert.equal(fetchCalled, false);
    assert.equal(fallbackCalled, true);
    assert.equal(result.success, true);
    assert.equal(result.provider, "email");
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    if (prevToken === undefined) delete process.env.FONNTE_TOKEN;
    else process.env.FONNTE_TOKEN = prevToken;
  }
});

test("Fase 4 Env & Preflight Check: .env.example and preflight-check document BOOKING_ACCESS_SECRET", () => {
  const envExample = fs.readFileSync(".env.example", "utf8");
  assert.match(envExample, /BOOKING_ACCESS_SECRET=/);
  assert.match(envExample, /PDP_ENCRYPTION_KEY=/);
  assert.match(envExample, /CRON_SECRET=/);

  const preflightSrc = fs.readFileSync("scripts/preflight-check.mjs", "utf8");
  assert.match(preflightSrc, /BOOKING_ACCESS_SECRET/);
});
