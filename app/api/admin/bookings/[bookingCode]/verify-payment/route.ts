import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/admin/auth";
import { getServerDbClient } from "@/lib/supabase/admin";
import { getNotificationProvider } from "@/lib/notifications";
import { buildEticketUrl } from "@/lib/config/site";
import { logUserActivity } from "@/lib/activity/logger";

export async function POST(
  req: Request,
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

    const { bookingCode } = await params;
    const body = await req.json().catch(() => ({}));
    const action = body.action === "reject" ? "reject" : body.action === "approve" ? "approve" : "";
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 400) : "";
    const releaseQuota = Boolean(body.releaseQuota);

    if (!action) {
      return NextResponse.json(
        { success: false, error: "Aksi tidak valid. Gunakan approve atau reject." },
        { status: 400 }
      );
    }

    if (action === "reject" && !reason) {
      return NextResponse.json(
        { success: false, error: "Alasan penolakan bukti pembayaran wajib diisi." },
        { status: 400 }
      );
    }

    const db = await getServerDbClient();
    const { data: bookingMeta } = await (db.from("bookings") as any)
      .select(
        "customer_id, customer_whatsapp, customer_email, customer_name, total_amount, trip_schedules(tour_packages(title))"
      )
      .eq("booking_code", bookingCode)
      .maybeSingle();

    if (action === "approve") {
      const { data: rpcResult, error: rpcErr } = await (db.rpc as any)(
        "approve_static_qris_payment_atomic",
        {
          p_booking_code: bookingCode,
          p_admin_id: auth.userId,
          p_notes: reason || `Disetujui oleh ${auth.fullName}`,
        }
      );

      if (rpcErr) {
        return NextResponse.json(
          { success: false, error: `Gagal menyetujui pembayaran: ${rpcErr.message}` },
          { status: 500 }
        );
      }

      if (!rpcResult?.ok) {
        return NextResponse.json(
          { success: false, error: rpcResult?.error || "Persetujuan pembayaran ditolak." },
          { status: Number(rpcResult?.httpStatus || 400) }
        );
      }

      await logUserActivity({
        userId: bookingMeta?.customer_id || null,
        userEmail: bookingMeta?.customer_email || null,
        action: "PAYMENT_PAID",
        description: `Pembayaran QRIS Statis ${bookingCode} disetujui Admin (${auth.fullName}) - E-Tiket ${rpcResult.ticketCode || "terbit"}`,
        metadata: {
          bookingCode,
          ticketCode: rpcResult.ticketCode || null,
          verifiedBy: auth.userId,
          totalAmount: Number(bookingMeta?.total_amount || 0),
        },
      });

      if (bookingMeta && !rpcResult.alreadyProcessed) {
        try {
          const tripTitle =
            bookingMeta.trip_schedules?.tour_packages?.title || "Paket Wisata Nusabook";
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
          // Non-blocking notification failure
        }
      }

      return NextResponse.json({
        success: true,
        bookingCode,
        status: "PAID",
        ticketCode: rpcResult.ticketCode || null,
        alreadyProcessed: Boolean(rpcResult.alreadyProcessed),
        message: rpcResult.alreadyProcessed
          ? `Pesanan ${bookingCode} sudah berstatus PAID (idempotent).`
          : `Pembayaran ${bookingCode} disetujui! Kuota terkunci dan E-Tiket ${rpcResult.ticketCode || ""} diterbitkan.`,
      });
    }

    const { data: rejectResult, error: rejectErr } = await (db.rpc as any)(
      "reject_static_qris_payment_atomic",
      {
        p_booking_code: bookingCode,
        p_admin_id: auth.userId,
        p_reason: reason,
        p_cancel_and_release: releaseQuota,
      }
    );

    if (rejectErr) {
      return NextResponse.json(
        { success: false, error: `Gagal menolak bukti pembayaran: ${rejectErr.message}` },
        { status: 500 }
      );
    }

    if (!rejectResult?.ok) {
      return NextResponse.json(
        { success: false, error: rejectResult?.error || "Penolakan bukti bayar gagal diproses." },
        { status: Number(rejectResult?.httpStatus || 400) }
      );
    }

    await logUserActivity({
      userId: bookingMeta?.customer_id || null,
      userEmail: bookingMeta?.customer_email || null,
      action: "PAYMENT_PROOF_REJECTED",
      description: `Bukti bayar ${bookingCode} ditolak Admin (${auth.fullName}): ${reason}`,
      metadata: {
        bookingCode,
        nextStatus: rejectResult.status,
        quotaReleased: Boolean(rejectResult.quotaReleased),
        rejectedBy: auth.userId,
      },
    });

    return NextResponse.json({
      success: true,
      bookingCode,
      status: rejectResult.status,
      quotaReleased: Boolean(rejectResult.quotaReleased),
      reason,
      message: rejectResult.quotaReleased
        ? `Pembayaran ${bookingCode} ditolak dan kuota kursi dilepaskan kembali (CANCELLED).`
        : `Bukti bayar ${bookingCode} ditolak (${reason}). Pelanggan dapat mengunggah ulang bukti baru sebelum waktu habis.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memproses verifikasi pembayaran." },
      { status: 500 }
    );
  }
}
