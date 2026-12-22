import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export function hasServiceRoleKey(): boolean {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(key && key !== "your-service-role-key" && key.length > 20);
}

/**
 * Create a Supabase client with Service Role privileges for trusted server-to-server flows
 * (payment webhooks, scheduled cron jobs, and authorized admin operations).
 */
export function createAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !hasServiceRoleKey() || !serviceRoleKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi untuk operasi server tepercaya."
    );
  }

  return createSupabaseClient<any>(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export async function getServerDbClient() {
  if (hasServiceRoleKey()) {
    return createAdminClient();
  }
  try {
    const { createClient } = await import("@/lib/supabase/server");
    return await createClient();
  } catch {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !anonKey) {
      throw new Error("Kredensial Supabase belum dikonfigurasi pada environment.");
    }
    return createSupabaseClient<any>(supabaseUrl, anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
}
