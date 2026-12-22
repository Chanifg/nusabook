import { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBackofficeContext } from "@/lib/backoffice/context";
import { EscrowView, type PayoutRecord } from "@/components/dashboard/escrow-view";

export const metadata: Metadata = {
  title: "Keuangan & Escrow Vault - Nusabook Operator",
  description:
    "Pengelolaan rekening bersama, saldo siap cair, dan mutasi penarikan dana payout mitra agen.",
};

export default async function EscrowPage() {
  const { supabase, agent } = await getBackofficeContext();

  if (!agent) {
    redirect("/dashboard/profile");
  }

  const [paidBookingsRes, payoutsRes] = await Promise.all([
    supabase
      .from("bookings")
      .select("agent_payout_amount")
      .eq("agent_id", agent.id)
      .eq("payment_status", "PAID"),
    supabase
      .from("agent_payouts")
      .select("*")
      .eq("agent_id", agent.id)
      .order("requested_at", { ascending: false }),
  ]);

  const totalNetEarnings = ((paidBookingsRes.data || []) as any[]).reduce(
    (sum, row) => sum + Number(row.agent_payout_amount || 0),
    0
  );

  const rawPayouts = (payoutsRes.data || []) as any[];
  const totalDitransfer = rawPayouts
    .filter((p) => p.status === "TRANSFERRED")
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const saldoTertahan = rawPayouts
    .filter((p) => p.status === "REQUESTED" || p.status === "APPROVED")
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const saldoSiapCair = Math.max(
    0,
    totalNetEarnings - totalDitransfer - saldoTertahan
  );

  const initialPayouts: PayoutRecord[] = rawPayouts.map((p) => ({
    id: p.id,
    requestedAt: p.requested_at,
    amount: Number(p.amount || 0),
    bankName: p.bank_name,
    accountNumber: p.bank_account_number,
    accountHolder: p.bank_account_name,
    status: p.status,
    processedAt: p.processed_at || null,
    bankRefNumber: p.bank_reference_number || null,
  }));

  return (
    <EscrowView
      businessName={agent.business_name}
      bankName={agent.bank_name}
      bankAccountNumber={agent.bank_account_number}
      bankAccountName={agent.bank_account_name}
      initialSaldoTertahan={saldoTertahan}
      initialSaldoSiapCair={saldoSiapCair}
      initialTotalDitransfer={totalDitransfer}
      initialPayouts={initialPayouts}
    />
  );
}
