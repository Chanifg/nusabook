import { createClient } from "@/lib/supabase/server";
import { isSuperAdminRole } from "@/lib/auth/guards";
import {
  extractBookingTokenFromRequest,
  verifyBookingToken,
} from "./booking-token";

export interface BookingAccessContext {
  booking_code: string;
  customer_id?: string | null;
  agent_id?: string | null;
}

/**
 * Verifies caller authority to read or modify a booking record.
 * Accepts either a valid HMAC booking token (query/header/HttpOnly cookie)
 * or an authenticated Supabase session belonging to the customer, agent owner, or superadmin.
 */
export async function authorizeBookingAccess(
  request: Request,
  booking: BookingAccessContext
): Promise<{ authorized: boolean; mode: "token" | "user" | "agent" | "superadmin" | "denied" }> {
  const providedToken = extractBookingTokenFromRequest(request, booking.booking_code);
  if (verifyBookingToken(booking.booking_code, providedToken)) {
    return { authorized: true, mode: "token" };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { authorized: false, mode: "denied" };
    }

    if (booking.customer_id && booking.customer_id === user.id) {
      return { authorized: true, mode: "user" };
    }

    const { data: profile } = (await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle()) as { data: { role?: string } | null };

    if (isSuperAdminRole(profile?.role)) {
      return { authorized: true, mode: "superadmin" };
    }

    if (booking.agent_id) {
      const { data: agent } = (await supabase
        .from("travel_agents")
        .select("id")
        .eq("id", booking.agent_id)
        .eq("owner_id", user.id)
        .maybeSingle()) as { data: { id: string } | null };

      if (agent?.id) {
        return { authorized: true, mode: "agent" };
      }
    }
  } catch {
    // Non-request contexts or cookie unavailability fall back to denied
  }

  return { authorized: false, mode: "denied" };
}
