import { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getJakartaTodayDateString } from "@/lib/payment/pricing";
import { EscrowView, type PayoutRecord } from "@/components/dashboard/escrow-view";

export const metadata: Metadata = {
  title: "Keuangan & Escrow Vault - Nusabook Operator",
  description:
    "Pengelolaan rekening bersama, saldo siap cair, dan mutasi penarikan dana payout mitra agen.",
};

export default async function EscrowPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: agent } = (await supabase
    .from("travel_agents")
    .select("id, business_name, bank_name, bank_account_number, bank_account_name")
    .eq("owner_id", user.id)
    .maybeSingle()) as { data: any };

  if (!agent) {
    redirect("/dashboard");
  }

  const today = getJakartaTodayDateString();
  const [{ data: paidBookings }, { data: payoutsRows }] = await Promise.all([
    (supabase.from("bookings") as any)
      .select("agent_payout_amount, trip_schedules(departure_date)")
      .eq("agent_id", agent.id)
      .eq("payment_status", "PAID"),
    (supabase.from("agent_payouts") as any)
      .select("*")
      .eq("agent_id", agent.id)
      .order("requested_at", { ascending: false }),
  ]);

  let saldoTertahan = 0;
  let eligibleTotal = 0;
  let upcomingTripsCount = 0;

  for (const b of paidBookings || []) {
    const netAmount = Number(b.agent_payout_amount || 0);
    const depDate = String(b.trip_schedules?.departure_date || "").slice(0, 10);
    if (depDate && depDate < today) {
      eligibleTotal += netAmount;
    } else {
      saldoTertahan += netAmount;
      upcomingTripsCount += 1;
    }
  }

  let totalClaimed = 0;
  let totalDitransfer = 0;

  const payouts: PayoutRecord[] = (payoutsRows || []).map((row: any) => {
    const amount = Number(row.amount || 0);
    if (["REQUESTED", "APPROVED", "TRANSFERRED"].includes(row.status)) {
      totalClaimed += amount;
    }
    if (row.status === "TRANSFERRED") {
      totalDitransfer += Number(row.net_transferred || amount);
    }
    return {
      id: row.id,
      requestedAt: row.requested_at
        ? new Date(row.requested_at).toLocaleString("id-ID", {
            dateStyle: "medium",
            timeStyle: "short",
          })
        : "-",
      amount,
      bankName: row.bank_destination_name || agent.bank_name || "BCA",
      accountNumber: row.bank_destination_account || agent.bank_account_number || "-",
      accountHolder: row.bank_destination_holder || agent.bank_account_name || agent.business_name,
      status: row.status,
      processedAt: row.processed_at || null,
      bankRefNumber: row.bank_reference_number || null,
    };
  });

  const saldoSiapCair = Math.max(0, eligibleTotal - totalClaimed);

  return (
    <EscrowView
      businessName={agent.business_name}
      bankName={agent.bank_name || "BCA"}
      bankAccountNumber={agent.bank_account_number || "-"}
      bankAccountName={agent.bank_account_name || agent.business_name}
      initialSaldoTertahan={saldoTertahan}
      initialSaldoSiapCair={saldoSiapCair}
      initialTotalDitransfer={totalDitransfer}
      upcomingTripsCount={upcomingTripsCount}
      initialPayouts={payouts}
    />
  );
}
