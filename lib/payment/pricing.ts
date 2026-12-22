import { getServerDbClient } from "@/lib/supabase/admin";

export const QRIS_MAX_AMOUNT = 10_000_000; // Batas regulasi QRIS Bank Indonesia Rp10.000.000/transaksi
export const PLATFORM_FEE_RATE = 0.02;

export interface ResolvedSchedulePricing {
  scheduleId: string;
  agentId: string;
  tripTitle: string;
  departureDate: string | null;
  scheduleStatus: string;
  pricePerPax: number;
  baseSubtotal: number;
  groupDiscountPercent: number;
  groupDiscountAmount: number;
  totalAmount: number;
  platformFee: number;
  agentPayoutAmount: number;
  source: "database";
}

export function getJakartaTodayDateString(): string {
  const now = new Date();
  const jakartaMs = now.getTime() + 7 * 60 * 60 * 1000;
  return new Date(jakartaMs).toISOString().slice(0, 10);
}

export function isScheduleDeparturePast(departureDate: string | null | undefined): boolean {
  if (!departureDate) return false;
  const dateOnly = departureDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) return false;
  return dateOnly < getJakartaTodayDateString();
}

export function computeGroupPricing(pricePerPax: number, pax: number) {
  if (!Number.isFinite(pricePerPax) || pricePerPax <= 0) {
    throw new Error("Harga paket tidak valid.");
  }
  if (!Number.isInteger(pax) || pax < 1 || pax > 50) {
    throw new Error("Jumlah peserta (pax) harus berupa bilangan bulat antara 1 hingga 50.");
  }

  const baseSubtotal = Math.round(pricePerPax) * pax;
  const groupDiscountPercent = pax >= 5 ? 10 : pax >= 3 ? 5 : 0;
  const groupDiscountAmount = Math.round((baseSubtotal * groupDiscountPercent) / 100);
  const totalAmount = Math.max(0, baseSubtotal - groupDiscountAmount);
  const platformFee = Math.round(totalAmount * PLATFORM_FEE_RATE);
  const agentPayoutAmount = totalAmount - platformFee;

  return {
    pricePerPax: Math.round(pricePerPax),
    baseSubtotal,
    groupDiscountPercent,
    groupDiscountAmount,
    totalAmount,
    platformFee,
    agentPayoutAmount,
  };
}

export function validateQrisAmountLimit(amount: number, paymentMethod?: string): void {
  const normalized = (paymentMethod || "").toUpperCase();
  if (normalized.includes("QRIS") && amount > QRIS_MAX_AMOUNT) {
    throw new Error(
      `Nominal transaksi Rp ${amount.toLocaleString("id-ID")} melebihi batas maksimal QRIS (Rp ${QRIS_MAX_AMOUNT.toLocaleString("id-ID")}). Silakan pilih Virtual Account Bank.`
    );
  }
}

/**
 * Resolve authoritative schedule pricing, agent ownership, and departure date strictly from PostgreSQL.
 * Filters out soft-deleted packages/schedules and never trusts client-supplied price or agentId.
 */
export async function resolveSchedulePricing(
  scheduleId: string,
  pax: number,
  clientOverride?: any
): Promise<ResolvedSchedulePricing | null> {
  const supabase = clientOverride || (await getServerDbClient());
  let { data: schedule, error } = (await supabase
    .from("trip_schedules")
    .select(
      "id, departure_date, price_per_pax, status, deleted_at, tour_packages!inner(id, title, agent_id, is_published, deleted_at, travel_agents!inner(id, is_active))"
    )
    .eq("id", scheduleId)
    .is("deleted_at", null)
    .maybeSingle()) as { data: any; error: any };

  if (error && /deleted_at|does not exist/i.test(error.message || "")) {
    const legacyRes = (await supabase
      .from("trip_schedules")
      .select(
        "id, departure_date, price_per_pax, status, tour_packages!inner(id, title, agent_id, is_published, travel_agents!inner(id, is_active))"
      )
      .eq("id", scheduleId)
      .maybeSingle()) as { data: any; error: any };
    schedule = legacyRes.data;
    error = legacyRes.error;
  }

  if (error || !schedule) {
    return null;
  }

  const pkg = schedule.tour_packages;
  const agent = pkg?.travel_agents;
  if (!pkg?.is_published || pkg?.deleted_at || !agent?.is_active) {
    return null;
  }

  const computed = computeGroupPricing(Number(schedule.price_per_pax), pax);
  return {
    scheduleId: schedule.id,
    agentId: pkg.agent_id,
    tripTitle: pkg.title || "Paket Wisata Nusabook",
    departureDate: schedule.departure_date || null,
    scheduleStatus: schedule.status || "OPEN",
    ...computed,
    source: "database",
  };
}
