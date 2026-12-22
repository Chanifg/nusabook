import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { getServerDbClient } from "@/lib/supabase/admin";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ bookingCode: string }> }
) {
  try {
    const guard = await requireSuperAdmin();
    if (!guard.ok) return guard.response;

    const { bookingCode } = await params;
    const body = await req.json().catch(() => ({}));
    const reason =
      typeof body?.reason === "string" && body.reason.trim()
        ? body.reason.trim().slice(0, 150)
        : "ADMIN_CANCEL";

    const supabase = await getServerDbClient();
    const { data: rpcResult, error: rpcErr } = await (supabase.rpc as any)(
      "admin_cancel_booking_atomic",
      {
        p_booking_code: bookingCode,
        p_admin_id: guard.user.id,
        p_reason: reason,
      }
    );

    if (rpcErr) {
      return NextResponse.json(
        { success: false, error: `Gagal memproses pembatalan admin: ${rpcErr.message}` },
        { status: 500 }
      );
    }

    if (!rpcResult?.ok) {
      return NextResponse.json(
        { success: false, error: rpcResult?.error || "Pembatalan/refund ditolak." },
        { status: Number(rpcResult?.httpStatus || 400) }
      );
    }

    return NextResponse.json({
      success: true,
      bookingCode,
      status: rpcResult.status,
      message: `Pesanan ${bookingCode} berhasil diproses menjadi ${rpcResult.status} dan kuota disinkronkan.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal membatalkan pesanan oleh admin." },
      { status: 500 }
    );
  }
}
