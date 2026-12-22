import { NextResponse } from "next/server";
import { getPaymentGateway } from "@/lib/payment";
import { getNotificationProvider } from "@/lib/notifications";
import { getServerDbClient } from "@/lib/supabase/admin";
import { buildEticketUrl } from "@/lib/config/site";
import { logUserActivity } from "@/lib/activity/logger";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
    }

    const headersObj: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      headersObj[key.toLowerCase()] = value;
    });

    const gateway = getPaymentGateway();
    if (process.env.NODE_ENV === "production" && gateway.name === "mock") {
      return NextResponse.json(
        { error: "Mock payment webhook is forbidden in production" },
        { status: 403 }
      );
    }

    const verification = await gateway.verifyCallback(payload, headersObj, rawBody);
    const supabase = await getServerDbClient();

    // Record invalid cryptographic signatures directly in payment_logs
    if (!verification.isValid) {
      try {
        await (supabase.from("payment_logs") as any).insert({
          order_code: verification.bookingCode || payload?.merchant_ref || payload?.bookingCode || null,
          reference_id: verification.transactionId || payload?.reference || null,
          event_type: "WEBHOOK_INBOUND",
          provider: gateway.name,
          http_status: 401,
          raw_payload: payload,
          signature_valid: false,
          notes: "Rejected invalid webhook signature",
        });
      } catch {
        // Best-effort log on unauthorized payload
      }
      return NextResponse.json(
        { error: "Invalid cryptographic signature" },
        { status: 401 }
      );
    }

    const bookingCode = verification.bookingCode;
    if (!bookingCode) {
      return NextResponse.json(
        { error: "Booking code missing in callback" },
        { status: 400 }
      );
    }

    if (verification.status === "PAID") {
      const paidAmount = Math.round(Number(verification.paidAmount || 0));

      const { data: bookingMeta } = await (supabase.from("bookings") as any)
        .select("id, total_amount")
        .eq("booking_code", bookingCode)
        .maybeSingle();

      if (bookingMeta) {
        const expectedAmount = Math.round(Number(bookingMeta.total_amount || 0));
        if (paidAmount > 0 && paidAmount !== expectedAmount) {
          await (supabase.from("payment_logs") as any).insert({
            booking_id: bookingMeta.id,
            order_code: bookingCode,
            reference_id: verification.transactionId || null,
            event_type: "WEBHOOK_AMOUNT_MISMATCH",
            provider: gateway.name,
            http_status: 400,
            raw_payload: payload,
            signature_valid: true,
            notes: `Amount mismatch: expected=${expectedAmount}, paid=${paidAmount}`,
          });
          return NextResponse.json(
            {
              error: `Nominal pembayaran tidak sesuai (Diharapkan Rp ${expectedAmount}, diterima Rp ${paidAmount}).`,
            },
            { status: 400 }
          );
        }
      }

      const { data: rpcResult, error: rpcErr } = await (supabase.rpc as any)(
        "settle_qris_payment_atomic",
        {
          p_booking_code: bookingCode,
          p_reference_id: verification.transactionId || "",
          p_paid_amount: paidAmount,
          p_provider: gateway.name,
          p_raw_payload: payload,
          p_signature_valid: true,
        }
      );

      if (rpcErr) {
        return NextResponse.json(
          { error: `Gagal memproses transaksi database: ${rpcErr.message}` },
          { status: 500 }
        );
      }

      if (!rpcResult?.ok) {
        return NextResponse.json(
          { error: rpcResult?.error || "Settlement ditolak" },
          { status: Number(rpcResult?.httpStatus || 400) }
        );
      }

      if (rpcResult.alreadyProcessed) {
        return NextResponse.json({
          success: true,
          alreadyProcessed: true,
          message: "Pembayaran sudah diproses sebelumnya.",
          bookingCode,
          ticketCode: rpcResult.ticketCode || null,
          status: "PAID",
        });
      }

      if (rpcResult.requiresAdminRefund) {
        console.error("[FINANCE ALERT] PAID_AFTER_EXPIRED detected", {
          bookingCode,
          paidAmount,
          transactionId: verification.transactionId,
        });
        return NextResponse.json({
          success: true,
          requiresAdminRefund: true,
          message:
            "Pembayaran masuk setelah batas waktu habis. Status ditandai PAID_AFTER_EXPIRED untuk peninjauan/refund admin.",
          bookingCode,
          status: "PAID_AFTER_EXPIRED",
        });
      }

      // Send customer e-ticket notification + log PAYMENT_PAID non-blockingly
      try {
        const { data: bookingInfo } = await (supabase.from("bookings") as any)
          .select(
            "customer_id, customer_whatsapp, customer_email, customer_name, trip_schedules(tour_packages(title))"
          )
          .eq("booking_code", bookingCode)
          .maybeSingle();

        await logUserActivity({
          userId: bookingInfo?.customer_id || null,
          userEmail: bookingInfo?.customer_email || null,
          action: "PAYMENT_PAID",
          description: `Pembayaran ${bookingCode} lunas (${gateway.name}, Rp ${paidAmount.toLocaleString("id-ID")})`,
          metadata: {
            bookingCode,
            paidAmount,
            referenceId: verification.transactionId,
            provider: gateway.name,
          },
        });

        if (bookingInfo) {
          const tripTitle =
            bookingInfo.trip_schedules?.tour_packages?.title || "Paket Wisata Nusabook";
          const notificationProvider = getNotificationProvider();
          await notificationProvider.sendPaymentSuccess({
            recipientPhone: bookingInfo.customer_whatsapp || "",
            recipientEmail: bookingInfo.customer_email || undefined,
            customerName: bookingInfo.customer_name || "Wisatawan Nusabook",
            bookingCode,
            tripTitle,
            eTicketUrl: buildEticketUrl(bookingCode),
          });
        }
      } catch {
        // Notification failure must not roll back settled payment
      }

      return NextResponse.json({
        success: true,
        message: "Payment settled, quota confirmed, and E-Ticket generated atomically",
        bookingCode,
        ticketCode: rpcResult.ticketCode || null,
        status: "PAID",
      });
    }

    if (verification.status === "EXPIRED") {
      const { data: rpcResult, error: rpcErr } = await (supabase.rpc as any)(
        "expire_booking_atomic",
        {
          p_booking_code: bookingCode,
          p_provider: gateway.name,
          p_raw_payload: payload,
        }
      );

      if (rpcErr) {
        return NextResponse.json(
          { error: `Gagal mengeksekusi expire_booking_atomic: ${rpcErr.message}` },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        message: rpcResult?.expired
          ? "Booking expired and quota released atomically"
          : "Booking already in terminal state",
        bookingCode,
        status: rpcResult?.status || "EXPIRED",
      });
    }

    // Log FAILED / other non-settlement statuses
    await (supabase.from("payment_logs") as any).insert({
      order_code: bookingCode,
      reference_id: verification.transactionId || null,
      event_type: "WEBHOOK_INBOUND",
      provider: gateway.name,
      http_status: 200,
      raw_payload: payload,
      signature_valid: true,
      notes: `Webhook processed with status ${verification.status}`,
    });

    return NextResponse.json({
      success: true,
      message: "Webhook processed with status " + verification.status,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to process webhook" },
      { status: 500 }
    );
  }
}
