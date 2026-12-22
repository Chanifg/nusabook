import { createAdminClient, hasServiceRoleKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type ActivityActionType =
  | "LOGIN"
  | "REGISTER"
  | "CREATE_BOOKING"
  | "GENERATE_QRIS"
  | "PAYMENT_PAID"
  | "ACCOUNT_VERIFIED"
  | "ACCOUNT_REJECTED";

export interface LogUserActivityParams {
  userId?: string | null;
  userEmail?: string | null;
  action: ActivityActionType | string;
  description: string;
  metadata?: Record<string, unknown>;
}

/**
 * Non-blocking activity logger: failures are swallowed safely so main flows
 * (login, register, booking, QRIS webhook, verification) never error out.
 */
export async function logUserActivity(params: LogUserActivityParams): Promise<void> {
  try {
    const db = hasServiceRoleKey() ? createAdminClient() : await createClient();
    await (db.from("user_activity_logs") as any).insert({
      user_id: params.userId || null,
      user_email: params.userEmail || null,
      action: String(params.action).toUpperCase().slice(0, 40),
      description: String(params.description || "").slice(0, 500),
      metadata: params.metadata || {},
    });
  } catch {
    // Non-blocking by design
  }
}
