import { NextResponse } from "next/server";
import { getServerDbClient } from "@/lib/supabase/admin";
import { authorizeBookingAccess } from "@/lib/security/booking-auth";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ bookingCode: string }> }
) {
  const { bookingCode } = await params;

  try {
    const body = await request.json().catch(() => ({}));
    const reason =
      typeof body?.reason === "string" && body.reason.trim()
        ? body.reason.trim().slice(0, 120)
        : "USER_CANCEL";

    const supabase = await getServerDbClient();
    const { data: dbBooking, error: fetchErr } = await (supabase.from("bookings") as any)
      .select("id, booking_code, customer_id, agent_id, payment_status")
      .eq("booking_code", bookingCode)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json(
        { success: false, error: `Gagal memeriksa pesanan: ${fetchErr.message}` },
        { status: 500 }
      );
    }

    if (!dbBooking) {
      return NextResponse.json(
        { success: false, error: "Booking tidak ditemukan." },
        { status: 404 }
      );
    }

    const authz = await authorizeBookingAccess(request, {
      booking_code: dbBooking.booking_code,
      customer_id: dbBooking.customer_id,
      agent_id: dbBooking.agent_id,
    });

    if (!authz.authorized) {
      return NextResponse.json(
        { success: false, error: "Akses ditolak untuk membatalkan pesanan ini." },
        { status: 403 }
      );
    }

    const { data: rpcResult, error: rpcErr } = await (supabase.rpc as any)(
      "cancel_booking_atomic",
      {
        p_booking_code: bookingCode,
        p_reason: reason,
      }
    );

    if (rpcErr) {
      return NextResponse.json(
        { success: false, error: `Gagal membatalkan pesanan: ${rpcErr.message}` },
        { status: 500 }
      );
    }

    if (!rpcResult?.ok) {
      return NextResponse.json(
        { success: false, error: rpcResult?.error || "Pembatalan pesanan ditolak." },
        { status: Number(rpcResult?.httpStatus || 400) }
      );
    }

    return NextResponse.json({
      success: true,
      bookingCode,
      status: rpcResult.status || "CANCELLED",
      message: `Pesanan ${bookingCode} dibatalkan dan kuota kursi dilepaskan kembali.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal membatalkan pesanan." },
      { status: 500 }
    );
  }
}
