import { getServerDbClient } from "@/lib/supabase/admin";

function isPastExpiry(expiredAt: string | null | undefined, nowMs: number): boolean {
  if (!expiredAt) return false;
  const expiryMs = new Date(expiredAt).getTime();
  return Number.isFinite(expiryMs) && nowMs > expiryMs;
}

/**
 * Lazily expire a single UNPAID booking whose payment_expired_at has passed
 * inside one atomic database transaction (expire_booking_atomic).
 */
export async function expireBookingIfNeeded(
  bookingCode: string,
  clientOverride?: any
): Promise<boolean> {
  const supabase = clientOverride || (await getServerDbClient());
  const { data: candidate, error } = await (supabase.from("bookings") as any)
    .select("booking_code, payment_status, payment_expired_at")
    .eq("booking_code", bookingCode)
    .maybeSingle();

  if (error || !candidate) {
    return false;
  }

  if (
    candidate.payment_status !== "UNPAID" ||
    !isPastExpiry(candidate.payment_expired_at, Date.now())
  ) {
    return false;
  }

  const { data: rpcResult, error: rpcErr } = await (supabase.rpc as any)(
    "expire_booking_atomic",
    {
      p_booking_code: bookingCode,
      p_provider: "system_lazy_expiry",
      p_raw_payload: {
        bookingCode,
        expiredAt: candidate.payment_expired_at,
        triggeredAt: new Date().toISOString(),
      },
    }
  );

  if (rpcErr) {
    throw new Error(`Gagal mengeksekusi expire_booking_atomic: ${rpcErr.message}`);
  }

  return Boolean(rpcResult?.expired);
}

/**
 * Batch expire all overdue UNPAID bookings atomically via expire_booking_atomic.
 */
export async function expireOverdueBookingsBatch(clientOverride?: any): Promise<string[]> {
  const nowIso = new Date().toISOString();
  const expiredCodes: string[] = [];

  const supabase = clientOverride || (await getServerDbClient());
  const baseQuery = (supabase.from("bookings") as any)
    .select("booking_code, payment_expired_at")
    .eq("payment_status", "UNPAID")
    .lt("payment_expired_at", nowIso);
  const { data: expiredBookings, error } = await (
    typeof baseQuery?.limit === "function" ? baseQuery.limit(100) : baseQuery
  );

  if (error) {
    throw new Error(`Gagal membaca daftar pesanan kedaluwarsa: ${error.message}`);
  }

  for (const item of expiredBookings || []) {
    try {
      const { data: rpcResult, error: rpcErr } = await (supabase.rpc as any)(
        "expire_booking_atomic",
        {
          p_booking_code: item.booking_code,
          p_provider: "cron_scheduler",
          p_raw_payload: {
            bookingCode: item.booking_code,
            expiredAt: item.payment_expired_at,
            cronRunAt: nowIso,
          },
        }
      );

      if (!rpcErr && rpcResult?.expired) {
        expiredCodes.push(item.booking_code);
      } else if (rpcErr) {
        console.error("[Cron Expire] Gagal expire booking", item.booking_code, rpcErr.message);
      }
    } catch (err: any) {
      console.error("[Cron Expire] Exception saat expire booking", item.booking_code, err?.message);
    }
  }

  return expiredCodes;
}
