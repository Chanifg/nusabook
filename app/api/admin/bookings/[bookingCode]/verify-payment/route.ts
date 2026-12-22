import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminServiceClient, requireSuperAdmin } from "@/lib/admin/auth";
import { bookingStore } from "@/lib/booking-store";
import { getNotificationProvider } from "@/lib/notifications";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ bookingCode: string }> }
) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    const { bookingCode: identifier } = await params;
    const body = await request.json().catch(() => ({}));
    const action = body.action as
      | "approve"
      | "request_reupload"
      | "reject_cancel"
      | undefined;
    const reason =
      typeof body.reason === "string" && body.reason.trim()
        ? body.reason.trim()
        : null;

    if (
      action !== "approve" &&
      action !== "request_reupload" &&
      action !== "reject_cancel"
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Aksi tidak valid. Gunakan approve, request_reupload, atau reject_cancel.",
        },
        { status: 400 }
      );
    }

    const db = createAdminServiceClient() || (await createClient());
    const lookupCol = UUID_REGEX.test(identifier) ? "id" : "booking_code";

    const { data: booking, error: fetchErr } = (await (db.from("bookings") as any)
      .select(
        "id, booking_code, schedule_id, total_pax, total_amount, payable_amount, payment_status, customer_name, customer_email, customer_whatsapp"
      )
      .eq(lookupCol, identifier)
      .maybeSingle()) as any;

    if (fetchErr) {
      return NextResponse.json(
        { success: false, error: fetchErr.message },
        { status: 400 }
      );
    }

    if (!booking) {
      return NextResponse.json(
        { success: false, error: "Data booking tidak ditemukan." },
        { status: 404 }
      );
    }

    if (
      booking.payment_status === "PAID" ||
      booking.payment_status === "CANCELLED" ||
      booking.payment_status === "EXPIRED"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: `Booking sudah berstatus ${booking.payment_status} dan tidak dapat diverifikasi ulang.`,
        },
        { status: 409 }
      );
    }

    const nowIso = new Date().toISOString();

    if (action === "approve") {
      const { error: updateErr } = await (db.from("bookings") as any)
        .update({
          payment_status: "PAID",
          paid_at: nowIso,
          payment_verified_by: auth.userId,
          payment_verified_at: nowIso,
          payment_rejection_reason: null,
          updated_at: nowIso,
        })
        .eq("id", booking.id);

      if (updateErr) {
        return NextResponse.json(
          { success: false, error: updateErr.message },
          { status: 400 }
        );
      }

      if (booking.schedule_id && booking.total_pax) {
        await (db.rpc as any)("confirm_trip_quota", {
          p_schedule_id: booking.schedule_id,
          p_pax: booking.total_pax,
        });
      }

      const memBooking = bookingStore.getBookingByCode(booking.booking_code);
      if (memBooking) {
        bookingStore.updateBookingStatus(booking.booking_code, "PAID");
        bookingStore.confirmQuota(booking.schedule_id, booking.total_pax || 1);
      }

      try {
        const notif = getNotificationProvider();
        await notif.sendPaymentSuccess({
          recipientPhone: booking.customer_whatsapp || "",
          recipientEmail: booking.customer_email || "",
          customerName: booking.customer_name || "Wisatawan",
          bookingCode: booking.booking_code,
          tripTitle: "Paket Wisata Nusabook",
          eTicketUrl: `/bookings/${booking.booking_code}`,
        });
      } catch {
        // Non-blocking notification
      }

      return NextResponse.json({
        success: true,
        message: `Pembayaran ${booking.booking_code} disetujui (PAID). Kuota dikonfirmasi dan E-Ticket aktif.`,
        status: "PAID",
        verifiedAt: nowIso,
      });
    }

    if (action === "request_reupload") {
      const extendedExpiry = new Date(Date.now() + 20 * 60 * 1000).toISOString();
      const rejectionMsg =
        reason ||
        "Bukti transfer belum sesuai atau tidak terbaca. Silakan unggah ulang bukti transfer yang valid.";

      const { error: updateErr } = await (db.from("bookings") as any)
        .update({
          payment_status: "UNPAID",
          payment_expired_at: extendedExpiry,
          payment_rejection_reason: rejectionMsg,
          updated_at: nowIso,
        })
        .eq("id", booking.id);

      if (updateErr) {
        return NextResponse.json(
          { success: false, error: updateErr.message },
          { status: 400 }
        );
      }

      const memBooking = bookingStore.getBookingByCode(booking.booking_code);
      if (memBooking) {
        bookingStore.updateBookingStatus(booking.booking_code, "UNPAID");
      }

      return NextResponse.json({
        success: true,
        message: `Booking ${booking.booking_code} dikembalikan ke UNPAID (+20 menit) untuk unggah ulang bukti.`,
        status: "UNPAID",
        reason: rejectionMsg,
      });
    }

    // reject_cancel
    const cancelReason =
      reason || "Pembayaran ditolak oleh Super Admin dan pesanan dibatalkan.";

    const { error: cancelErr } = await (db.from("bookings") as any)
      .update({
        payment_status: "CANCELLED",
        payment_rejection_reason: cancelReason,
        payment_verified_by: auth.userId,
        payment_verified_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", booking.id);

    if (cancelErr) {
      return NextResponse.json(
        { success: false, error: cancelErr.message },
        { status: 400 }
      );
    }

    if (booking.schedule_id && booking.total_pax) {
      await (db.rpc as any)("release_trip_quota", {
        p_schedule_id: booking.schedule_id,
        p_pax: booking.total_pax,
      });
    }

    const memBooking = bookingStore.getBookingByCode(booking.booking_code);
    if (memBooking) {
      bookingStore.updateBookingStatus(booking.booking_code, "CANCELLED");
      bookingStore.releaseQuota(booking.schedule_id, booking.total_pax || 1);
    }

    return NextResponse.json({
      success: true,
      message: `Booking ${booking.booking_code} ditolak dan dibatalkan. Kuota kursi telah dilepas kembali.`,
      status: "CANCELLED",
      reason: cancelReason,
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: err?.message || "Gagal memproses verifikasi pembayaran.",
      },
      { status: 500 }
    );
  }
}
