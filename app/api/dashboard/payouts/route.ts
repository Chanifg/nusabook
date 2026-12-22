import { NextResponse } from "next/server";
import { requireAgentOwner } from "@/lib/auth/guards";
import { getServerDbClient } from "@/lib/supabase/admin";
import { getJakartaTodayDateString } from "@/lib/payment/pricing";
import { calculateSettlement } from "@/lib/admin/settlement";

export async function POST(request: Request) {
  try {
    const guard = await requireAgentOwner();
    if (!guard.ok) return guard.response;

    if (!guard.agentId) {
      return NextResponse.json(
        { success: false, error: "Profil agen tidak ditemukan." },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const requestedAmount = Math.round(Number(body?.amount || 0));

    if (!Number.isFinite(requestedAmount) || requestedAmount < 50_000) {
      return NextResponse.json(
        { success: false, error: "Minimal penarikan dana pencairan adalah Rp 50.000." },
        { status: 400 }
      );
    }

    const supabase = await getServerDbClient();
    const today = getJakartaTodayDateString();

    const [{ data: agent }, { data: paidBookings }, { data: existingPayouts }] =
      await Promise.all([
        (supabase.from("travel_agents") as any)
          .select("id, bank_name, bank_account_number, bank_account_name")
          .eq("id", guard.agentId)
          .single(),
        (supabase.from("bookings") as any)
          .select("agent_payout_amount, trip_schedules(departure_date)")
          .eq("agent_id", guard.agentId)
          .eq("payment_status", "PAID"),
        (supabase.from("agent_payouts") as any)
          .select("amount, status")
          .eq("agent_id", guard.agentId)
          .in("status", ["REQUESTED", "APPROVED", "TRANSFERRED"]),
      ]);

    if (!agent) {
      return NextResponse.json(
        { success: false, error: "Rekening mitra agen belum terdaftar." },
        { status: 404 }
      );
    }

    const totalEligible = (paidBookings || []).reduce((sum: number, b: any) => {
      const depDate = String(b.trip_schedules?.departure_date || "").slice(0, 10);
      if (depDate && depDate < today) {
        return sum + Number(b.agent_payout_amount || 0);
      }
      return sum;
    }, 0);

    const totalClaimed = (existingPayouts || []).reduce(
      (sum: number, p: any) => sum + Number(p.amount || 0),
      0
    );

    const availableBalance = Math.max(0, totalEligible - totalClaimed);
    if (requestedAmount > availableBalance) {
      return NextResponse.json(
        {
          success: false,
          error: `Nominal penarikan melebihi saldo siap cair (Tersedia Rp ${availableBalance.toLocaleString("id-ID")}).`,
        },
        { status: 400 }
      );
    }

    const settlement = calculateSettlement(requestedAmount);
    const { data: inserted, error: insertErr } = await (supabase.from("agent_payouts") as any)
      .insert({
        agent_id: guard.agentId,
        amount: requestedAmount,
        platform_deduction: settlement.platformFee,
        net_transferred: settlement.netPayout,
        status: "REQUESTED",
        bank_destination_name: agent.bank_name || "BCA",
        bank_destination_account: agent.bank_account_number || "-",
        bank_destination_holder: agent.bank_account_name || "Mitra Nusabook",
      })
      .select("*")
      .single();

    if (insertErr) {
      return NextResponse.json(
        { success: false, error: `Gagal mengajukan pencairan: ${insertErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        payout: inserted,
        availableBalance: availableBalance - requestedAmount,
        message: "Pengajuan pencairan dana berhasil disimpan dan diteruskan ke Super Admin.",
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memproses pengajuan payout." },
      { status: 500 }
    );
  }
}
