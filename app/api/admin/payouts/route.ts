import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { getServerDbClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const guard = await requireSuperAdmin();
    if (!guard.ok) return guard.response;

    const supabase = await getServerDbClient();
    const { data: rows, error } = await (supabase.from("agent_payouts") as any)
      .select("*, travel_agents(business_name, city)")
      .order("requested_at", { ascending: false })
      .limit(100);

    if (error) {
      return NextResponse.json(
        { success: false, error: `Gagal memuat daftar payout: ${error.message}` },
        { status: 500 }
      );
    }

    const payouts = (rows || []).map((p: any) => ({
      id: p.id,
      agentId: p.agent_id,
      agentName: p.travel_agents?.business_name || "Mitra Nusabook",
      agentCity: p.travel_agents?.city || "-",
      amount: Number(p.amount || 0),
      platformDeduction: Number(p.platform_deduction || 0),
      netTransferred: Number(p.net_transferred || 0),
      status: p.status,
      bankName: p.bank_destination_name,
      bankAccountNumber: p.bank_destination_account,
      bankAccountHolder: p.bank_destination_holder,
      bankReferenceNumber: p.bank_reference_number || null,
      requestedAt: p.requested_at,
      processedAt: p.processed_at || null,
    }));

    return NextResponse.json({ success: true, payouts });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat data payout admin." },
      { status: 500 }
    );
  }
}
