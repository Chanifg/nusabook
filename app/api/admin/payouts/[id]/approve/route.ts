import { NextResponse } from "next/server";
import { calculateSettlement } from "@/lib/admin/settlement";
import { createClient } from "@/lib/supabase/server";
import { createAdminServiceClient, requireSuperAdmin } from "@/lib/admin/auth";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const action = body.action === "reject" ? "reject" : "approve";
    const bankRefNumber =
      typeof body.bankRefNumber === "string" && body.bankRefNumber.trim()
        ? body.bankRefNumber.trim()
        : `TRF-NBK-${Date.now()}`;
    const notes = typeof body.notes === "string" ? body.notes.trim() : null;

    const db = createAdminServiceClient() || (await createClient());

    const { data: existingPayout, error: fetchError } = (await db
      .from("agent_payouts")
      .select("id, agent_id, amount, status")
      .eq("id", id)
      .maybeSingle()) as any;

    if (fetchError) {
      return NextResponse.json(
        { success: false, error: fetchError.message },
        { status: 400 }
      );
    }

    if (!existingPayout) {
      return NextResponse.json(
        { success: false, error: "Data pengajuan payout tidak ditemukan." },
        { status: 404 }
      );
    }

    if (existingPayout.status === "TRANSFERRED" || existingPayout.status === "REJECTED") {
      return NextResponse.json(
        {
          success: false,
          error: `Payout sudah berstatus ${existingPayout.status} dan tidak dapat diproses ulang.`,
        },
        { status: 409 }
      );
    }

    const grossAmount = Number(existingPayout.amount || body.grossAmount || 0);
    const settlement = calculateSettlement(grossAmount);
    const processedAt = new Date().toISOString();
    const nextStatus = action === "reject" ? "REJECTED" : "TRANSFERRED";

    const { data: updatedPayout, error: updateError } = (await db
      .from("agent_payouts")
      .update({
        status: nextStatus,
        bank_reference_number: action === "approve" ? bankRefNumber : null,
        processed_at: processedAt,
        notes:
          notes ||
          (action === "approve"
            ? `Disetujui oleh ${auth.fullName}`
            : `Ditolak oleh ${auth.fullName}`),
      } as any)
      .eq("id", id)
      .select("*")
      .single()) as any;

    if (updateError) {
      return NextResponse.json(
        { success: false, error: updateError.message },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message:
        action === "approve"
          ? `Pencairan dana payout ${id} telah disetujui dan ditransfer`
          : `Pengajuan payout ${id} telah ditolak`,
      payoutId: id,
      payout: updatedPayout,
      bankRefNumber: action === "approve" ? bankRefNumber : null,
      settlement,
      status: nextStatus,
      transferredAt: processedAt,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memproses approval payout" },
      { status: 400 }
    );
  }
}
