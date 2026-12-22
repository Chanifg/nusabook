import { NextResponse } from "next/server";
import { calculateSettlement } from "@/lib/admin/settlement";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasServiceRoleKey } from "@/lib/supabase/admin";
import { requireSuperAdmin } from "@/lib/auth/guards";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const guard = await requireSuperAdmin();
    if (!guard.ok) return guard.response;

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const bankRefNumber =
      typeof body.bankRefNumber === "string" ? body.bankRefNumber.trim() : "";

    if (!bankRefNumber) {
      return NextResponse.json(
        { success: false, error: "Nomor referensi transfer bank wajib diisi." },
        { status: 400 }
      );
    }

    const supabase = hasServiceRoleKey() ? createAdminClient() : await createClient();
    const { data: payout, error: fetchErr } = (await supabase
      .from("agent_payouts")
      .select("id, amount, status")
      .eq("id", id)
      .maybeSingle()) as { data: { id: string; amount: number; status: string } | null; error: any };

    if (fetchErr || !payout) {
      return NextResponse.json(
        { success: false, error: "Data pengajuan payout tidak ditemukan." },
        { status: 404 }
      );
    }

    if (payout.status !== "REQUESTED" && payout.status !== "APPROVED") {
      return NextResponse.json(
        {
          success: false,
          error: `Payout tidak dapat disetujui karena status saat ini adalah ${payout.status}.`,
        },
        { status: 409 }
      );
    }

    const grossAmount = Number(payout.amount);
    const settlement = calculateSettlement(grossAmount);
    const transferredAt = new Date().toISOString();

    const { error: updateErr } = await (supabase.from("agent_payouts") as any)
      .update({
        status: "TRANSFERRED",
        bank_reference_number: bankRefNumber,
        processed_at: transferredAt,
      })
      .eq("id", id)
      .in("status", ["REQUESTED", "APPROVED"]);

    if (updateErr) {
      return NextResponse.json(
        { success: false, error: updateErr.message },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Pencairan dana payout ${id} telah disetujui dan ditransfer`,
      payoutId: id,
      bankRefNumber,
      settlement,
      status: "TRANSFERRED",
      transferredAt,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Gagal memproses approval payout" },
      { status: 400 }
    );
  }
}
