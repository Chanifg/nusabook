import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getPlatformSettings } from "@/lib/platform/settings";

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: "Sesi tidak valid. Silakan masuk terlebih dahulu." },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const amount = Number(body.amount);
    const notes = typeof body.notes === "string" ? body.notes.trim() : null;

    const settings = await getPlatformSettings();
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { success: false, error: "Nominal pencairan dana tidak valid." },
        { status: 400 }
      );
    }

    if (amount < settings.minPayoutAmount) {
      return NextResponse.json(
        {
          success: false,
          error: `Minimal penarikan dana adalah Rp ${Math.round(settings.minPayoutAmount).toLocaleString("id-ID")}.`,
        },
        { status: 400 }
      );
    }

    const { data: agent } = (await supabase
      .from("travel_agents")
      .select("id, business_name, bank_name, bank_account_number, bank_account_name")
      .eq("owner_id", user.id)
      .maybeSingle()) as any;

    if (!agent) {
      return NextResponse.json(
        { success: false, error: "Profil agen travel tidak ditemukan." },
        { status: 404 }
      );
    }

    if (!agent.bank_name || !agent.bank_account_number || !agent.bank_account_name) {
      return NextResponse.json(
        {
          success: false,
          error: "Lengkapi data rekening bank di halaman Profil Usaha sebelum mengajukan pencairan.",
        },
        { status: 400 }
      );
    }

    const [paidBookingsRes, existingPayoutsRes] = await Promise.all([
      supabase
        .from("bookings")
        .select("agent_payout_amount")
        .eq("agent_id", agent.id)
        .eq("payment_status", "PAID"),
      supabase
        .from("agent_payouts")
        .select("amount, status")
        .eq("agent_id", agent.id)
        .in("status", ["REQUESTED", "APPROVED", "TRANSFERRED"]),
    ]);

    const totalNetEarnings = ((paidBookingsRes.data || []) as any[]).reduce(
      (sum, row) => sum + Number(row.agent_payout_amount || 0),
      0
    );
    const totalCommitted = ((existingPayoutsRes.data || []) as any[]).reduce(
      (sum, row) => sum + Number(row.amount || 0),
      0
    );
    const availableBalance = Math.max(0, totalNetEarnings - totalCommitted);

    if (amount > availableBalance) {
      return NextResponse.json(
        {
          success: false,
          error: `Nominal penarikan melebihi saldo siap cair (Rp ${Math.round(availableBalance).toLocaleString("id-ID")}).`,
        },
        { status: 400 }
      );
    }

    const { data: created, error: insertError } = (await supabase
      .from("agent_payouts")
      .insert({
        agent_id: agent.id,
        amount,
        bank_name: agent.bank_name,
        bank_account_number: agent.bank_account_number,
        bank_account_name: agent.bank_account_name,
        status: "REQUESTED",
        notes,
      } as any)
      .select("*")
      .single()) as any;

    if (insertError) {
      return NextResponse.json(
        { success: false, error: insertError.message },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Pengajuan pencairan dana berhasil dikirim ke Super Admin.",
      payout: created,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal mengajukan pencairan dana." },
      { status: 500 }
    );
  }
}
