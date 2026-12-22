import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "./config";

let softDeleteUnsupportedUntil = 0;

export function shouldAttemptSoftDeleteFilter(): boolean {
  return Date.now() > softDeleteUnsupportedUntil;
}

export function rememberSoftDeleteUnsupported(): void {
  softDeleteUnsupportedUntil = Date.now() + 60_000;
}

/**
 * Cookie-free Supabase client for public catalog and storefront read queries.
 * Avoids request-cookie reads so public pages remain cacheable and fast.
 */
export function createPublicReadClient() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  const { url, anonKey } = getSupabasePublicConfig();
  const activeKey =
    serviceKey && serviceKey !== "your-service-role-key" && serviceKey.length > 20
      ? serviceKey
      : anonKey;

  return createSupabaseClient<any>(url, activeKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
