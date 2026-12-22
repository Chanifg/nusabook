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
    const rawAction = String(body.action || "").trim();
    const action =
      rawAction === "approve"
        ? "approve"
        : rawAction === "reject" ||
            rawAction === "request_reupload" ||
            rawAction === "reject_cancel"
          ? "reject"
          : "";
    const reason =
      typeof body.reason === "string" ? body.reason.trim().slice(0, 400) : "";
    const releaseQuota =
      rawAction === "reject_cancel" || Boolean(body.releaseQuota);

    if (!action) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Aksi tidak valid. Gunakan approve, reject, request_reupload, atau reject_cancel.",
        },
        { status: 400 }
      );
    }

    if (action === "reject" && !reason && rawAction === "reject") {
      return NextResponse.json(
        { success: false, error: "Alasan penolakan bukti pembayaran wajib diisi." },
        { status: 400 }
      );
    }

    const db = await getServerDbClient();
    const { data: bookingMeta } = await (db.from("bookings") as any)
      .select(
        "id, schedule_id, total_pax, customer_id, customer_whatsapp, customer_email, customer_name, total_amount, payment_status, trip_schedules(tour_packages(title))"
      )
      .eq("booking_code", bookingCode)
      .maybeSingle();

    const nowIso = new Date().toISOString();

    if (action === "approve") {
      const { data: rpcResult, error: rpcErr } = await (db.rpc as any)(
        "approve_static_qris_payment_atomic",
        {
          p_booking_code: bookingCode,
          p_admin_id: auth.userId,
          p_notes: reason || `Disetujui oleh ${auth.fullName}`,
        }
      );

      let ticketCode: string | null = rpcResult?.ticketCode || null;
      let alreadyProcessed = Boolean(rpcResult?.alreadyProcessed);

      if (rpcErr) {
        if (!bookingMeta) {
          return NextResponse.json(
            { success: false, error: "Pesanan tidak ditemukan." },
            { status: 404 }
          );
        }
        if (bookingMeta.payment_status === "PAID") {
          alreadyProcessed = true;
        } else {
          const { error: updErr } = await (db.from("bookings") as any)
            .update({
              payment_status: "PAID",
              paid_at: nowIso,
              payment_verified_by: auth.userId,
              payment_verified_at: nowIso,
              payment_rejection_reason: null,
              updated_at: nowIso,
            })
            .eq("id", bookingMeta.id);

          if (updErr) {
            return NextResponse.json(
              { success: false, error: `Gagal menyetujui pembayaran: ${updErr.message}` },
              { status: 500 }
            );
          }

          if (bookingMeta.schedule_id && bookingMeta.total_pax) {
            await (db.rpc as any)("confirm_trip_quota", {
              p_schedule_id: bookingMeta.schedule_id,
              p_pax: bookingMeta.total_pax,
            });
          }
        }
      } else if (!rpcResult?.ok) {
        return NextResponse.json(
          { success: false, error: rpcResult?.error || "Persetujuan pembayaran ditolak." },
          { status: Number(rpcResult?.httpStatus || 400) }
        );
      }

      await logUserActivity({
        userId: bookingMeta?.customer_id || null,
        userEmail: bookingMeta?.customer_email || null,
        action: "PAYMENT_PAID",
        description: `Pembayaran QRIS Statis ${bookingCode} disetujui Admin (${auth.fullName}) - E-Tiket ${ticketCode || "terbit"}`,
        metadata: {
          bookingCode,
          ticketCode,
          verifiedBy: auth.userId,
          totalAmount: Number(bookingMeta?.total_amount || 0),
        },
      });

      if (bookingMeta && !alreadyProcessed) {
        try {
          const tripTitle =
            bookingMeta.trip_schedules?.tour_packages?.title ||
            "Paket Wisata Nusabook";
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
        ticketCode,
        alreadyProcessed,
        verifiedAt: nowIso,
        message: alreadyProcessed
          ? `Pesanan ${bookingCode} sudah berstatus PAID (idempotent).`
          : `Pembayaran ${bookingCode} disetujui! Kuota terkunci dan E-Tiket ${ticketCode || ""} diterbitkan.`,
      });
    }

    const effectiveReason =
      reason ||
      (releaseQuota
        ? "Pembayaran ditolak oleh Super Admin dan pesanan dibatalkan."
        : "Bukti transfer belum sesuai atau tidak terbaca. Silakan unggah ulang bukti transfer yang valid.");

    const { data: rejectResult, error: rejectErr } = await (db.rpc as any)(
      "reject_static_qris_payment_atomic",
      {
        p_booking_code: bookingCode,
        p_admin_id: auth.userId,
        p_reason: effectiveReason,
        p_cancel_and_release: releaseQuota,
      }
    );

    let nextStatus = releaseQuota ? "CANCELLED" : "UNPAID";
    let quotaReleased = releaseQuota;

    if (rejectErr) {
      if (!bookingMeta) {
        return NextResponse.json(
          { success: false, error: "Pesanan tidak ditemukan." },
          { status: 404 }
        );
      }

      const updateFields: Record<string, any> = {
        payment_status: nextStatus,
        payment_rejection_reason: effectiveReason,
        payment_verified_by: auth.userId,
        updated_at: nowIso,
      };
      if (releaseQuota) {
        updateFields.payment_verified_at = nowIso;
      } else {
        updateFields.payment_expired_at = new Date(
          Date.now() + 20 * 60 * 1000
        ).toISOString();
      }

      const { error: fallbackErr } = await (db.from("bookings") as any)
        .update(updateFields)
        .eq("id", bookingMeta.id);

      if (fallbackErr) {
        return NextResponse.json(
          { success: false, error: `Gagal menolak bukti pembayaran: ${fallbackErr.message}` },
          { status: 500 }
        );
      }

      if (releaseQuota && bookingMeta.schedule_id && bookingMeta.total_pax) {
        await (db.rpc as any)("release_trip_quota", {
          p_schedule_id: bookingMeta.schedule_id,
          p_pax: bookingMeta.total_pax,
        });
      }
    } else if (!rejectResult?.ok) {
      return NextResponse.json(
        {
          success: false,
          error: rejectResult?.error || "Penolakan bukti bayar gagal diproses.",
        },
        { status: Number(rejectResult?.httpStatus || 400) }
      );
    } else {
      nextStatus = rejectResult.status;
      quotaReleased = Boolean(rejectResult.quotaReleased);
    }

    await logUserActivity({
      userId: bookingMeta?.customer_id || null,
      userEmail: bookingMeta?.customer_email || null,
      action: "PAYMENT_PROOF_REJECTED",
      description: `Bukti bayar ${bookingCode} ditolak Admin (${auth.fullName}): ${effectiveReason}`,
      metadata: {
        bookingCode,
        nextStatus,
        quotaReleased,
        rejectedBy: auth.userId,
      },
    });

    return NextResponse.json({
      success: true,
      bookingCode,
      status: nextStatus,
      quotaReleased,
      reason: effectiveReason,
      message: quotaReleased
        ? `Pembayaran ${bookingCode} ditolak dan kuota kursi dilepaskan kembali (CANCELLED).`
        : `Bukti bayar ${bookingCode} ditolak (${effectiveReason}). Pelanggan dapat mengunggah ulang bukti baru sebelum waktu habis.`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memproses verifikasi pembayaran." },
      { status: 500 }
    );
  }
}
