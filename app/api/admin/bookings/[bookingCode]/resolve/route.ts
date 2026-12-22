import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { getServerDbClient } from "@/lib/supabase/admin";
import { getNotificationProvider } from "@/lib/notifications";
import { buildEticketUrl } from "@/lib/config/site";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ bookingCode: string }> }
) {
  try {
    const guard = await requireSuperAdmin();
    if (!guard.ok) return guard.response;

    const { bookingCode } = await params;
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "").toUpperCase();

    if (action !== "REFUND" && action !== "CONFIRM_MANUAL") {
      return NextResponse.json(
        { success: false, error: "Aksi tidak valid. Pilih REFUND atau CONFIRM_MANUAL." },
        { status: 400 }
      );
    }

    const supabase = await getServerDbClient();

    const { data: bookingMeta } = await (supabase.from("bookings") as any)
      .select(
        "customer_whatsapp, customer_email, customer_name, trip_schedules(tour_packages(title))"
      )
      .eq("booking_code", bookingCode)
      .maybeSingle();

    const { data: rpcResult, error: rpcErr } = await (supabase.rpc as any)(
      "resolve_flagged_booking_atomic",
      {
        p_booking_code: bookingCode,
        p_action: action,
        p_admin_id: guard.user.id,
      }
    );

    if (rpcErr) {
      return NextResponse.json(
        { success: false, error: `Gagal memproses resolusi database: ${rpcErr.message}` },
        { status: 500 }
      );
    }

    if (!rpcResult?.ok) {
      return NextResponse.json(
        { success: false, error: rpcResult?.error || "Gagal memproses transaksi." },
        { status: Number(rpcResult?.httpStatus || 400) }
      );
    }

    if (action === "REFUND") {
      return NextResponse.json({
        success: true,
        bookingCode,
        status: "REFUNDED",
        message: `Pesanan ${bookingCode} telah ditandai sebagai REFUNDED.`,
      });
    }

    if (bookingMeta) {
      const tripTitle =
        bookingMeta.trip_schedules?.tour_packages?.title || "Paket Wisata Nusabook";
      try {
        const notificationProvider = getNotificationProvider();
        await notificationProvider.sendPaymentSuccess({
          recipientPhone: bookingMeta.customer_whatsapp || "",
          recipientEmail: bookingMeta.customer_email || undefined,
          customerName: bookingMeta.customer_name || "Wisatawan Nusabook",
          bookingCode,
          tripTitle,
          eTicketUrl: buildEticketUrl(bookingCode),
        });
      } catch {
        // Non-fatal notification failure
      }
    }

    return NextResponse.json({
      success: true,
      bookingCode,
      ticketCode: rpcResult.ticketCode || null,
      status: "PAID",
      message: `Pesanan ${bookingCode} berhasil dikonfirmasi manual (PAID) dan E-Tiket diterbitkan.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memproses resolusi admin." },
      { status: 500 }
    );
  }
}
