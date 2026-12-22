import { NextResponse } from "next/server";
import { getServerDbClient } from "@/lib/supabase/admin";
import { getPaymentGateway } from "@/lib/payment";
import { maskNik } from "@/lib/security/pdp-crypto";
import { validateQrisAmountLimit } from "@/lib/payment/pricing";
import { expireBookingIfNeeded } from "@/lib/bookings/expiration";
import { authorizeBookingAccess } from "@/lib/security/booking-auth";
import { getLocalDevBookingRecord } from "@/lib/local-dev-fixture";

function sanitizePassengerList(passengers: any[] | undefined) {
  if (!Array.isArray(passengers)) return [];
  return passengers.map(({ id_card_encrypted: _omit, ...p }) => ({
    ...p,
    id_card_number: p.id_card_number ? maskNik(String(p.id_card_number)) : null,
  }));
}
 
function sanitizePublicAgent(agent: any) {
  if (!agent) return null;
  const { bank_account_number: _omitAcct, owner_id: _omitOwner, ...safe } = agent;
  return safe;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ bookingCode: string }> }
) {
  const { bookingCode } = await params;

  try {
    await expireBookingIfNeeded(bookingCode);

    const supabase = await getServerDbClient();
    const { data: dbBookingData, error } = await (supabase.from("bookings") as any)
      .select(
        "*, travel_agents(id, business_name, slug, city, whatsapp_number, is_verified), trip_schedules(*, tour_packages(*)), booking_passengers(*), payments(*), e_tickets(*)"
      )
      .eq("booking_code", bookingCode)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { success: false, error: `Gagal membaca data pesanan: ${error.message}` },
        { status: 500 }
      );
    }

    const bData = dbBookingData || getLocalDevBookingRecord(bookingCode);

    if (!bData) {
      return NextResponse.json(
        { success: false, error: "Booking tidak ditemukan." },
        { status: 404 }
      );
    }

    const authz = await authorizeBookingAccess(request, {
      booking_code: bData.booking_code,
      customer_id: bData.customer_id,
      agent_id: bData.agent_id,
    });

    if (!authz.authorized) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Akses ditolak: Token akses pemesanan tidak valid atau Anda harus masuk ke akun pemilik pesanan.",
        },
        { status: 403 }
      );
    }

    const payRow = Array.isArray(bData.payments) ? bData.payments[0] : bData.payments;
    const ticketRow = Array.isArray(bData.e_tickets) ? bData.e_tickets[0] : bData.e_tickets;

    return NextResponse.json({
      success: true,
      booking: {
        ...bData,
        travel_agents: sanitizePublicAgent(bData.travel_agents),
        qrCodeUrl: payRow?.qris_url || null,
        checkoutUrl: payRow?.checkout_url || null,
        paymentInstructions: payRow?.instructions || [],
        paymentProofUrl: bData.payment_proof_url || null,
        paymentProofUploadedAt: bData.payment_proof_uploaded_at || null,
        paymentRejectionReason: bData.payment_rejection_reason || null,
        ticketCode: ticketRow?.ticket_code || null,
        eTicket: ticketRow || null,
        booking_passengers: sanitizePassengerList(bData.booking_passengers),
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal mengambil detail pesanan." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ bookingCode: string }> }
) {
  const { bookingCode } = await params;

  try {
    await expireBookingIfNeeded(bookingCode);
    const body = await request.json();

    if (body?.status !== undefined || body?.payment_status !== undefined) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Status pembayaran hanya dapat diproses melalui verifikasi webhook payment gateway.",
        },
        { status: 403 }
      );
    }

    const nextPaymentMethod =
      typeof body?.payment_method === "string" ? body.payment_method.trim().toUpperCase() : "";

    if (!nextPaymentMethod) {
      return NextResponse.json(
        { success: false, error: "Tidak ada perubahan metode pembayaran yang valid." },
        { status: 400 }
      );
    }

    const supabase = await getServerDbClient();
    const { data: dbBooking, error: fetchErr } = await (supabase.from("bookings") as any)
      .select(
        "id, booking_code, customer_id, agent_id, customer_name, customer_email, customer_whatsapp, payment_status, payment_expired_at, total_amount, trip_schedules(tour_packages(title))"
      )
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
        {
          success: false,
          error: "Akses ditolak: Anda tidak berwenang mengubah pesanan ini.",
        },
        { status: 403 }
      );
    }

    if (dbBooking.payment_status !== "UNPAID") {
      return NextResponse.json(
        {
          success: false,
          error: "Metode pembayaran hanya dapat diubah saat pesanan berstatus UNPAID.",
        },
        { status: 409 }
      );
    }

    const totalAmount = Math.round(Number(dbBooking.total_amount || 0));
    try {
      validateQrisAmountLimit(totalAmount, nextPaymentMethod);
    } catch (limitErr: any) {
      return NextResponse.json(
        { success: false, error: limitErr.message },
        { status: 400 }
      );
    }

    const gateway = getPaymentGateway();
    const remainingMins = dbBooking.payment_expired_at
      ? Math.max(
          1,
          Math.ceil((new Date(dbBooking.payment_expired_at).getTime() - Date.now()) / 60000)
        )
      : 20;

    const newInvoice = await gateway.createInvoice({
      bookingCode: `${bookingCode}-M${Date.now().toString().slice(-4)}`,
      amount: totalAmount,
      customerName: dbBooking.customer_name || "Wisatawan",
      customerEmail: dbBooking.customer_email || "guest@nusabook.id",
      customerPhone: dbBooking.customer_whatsapp || "-",
      tripTitle: dbBooking.trip_schedules?.tour_packages?.title || "Paket Wisata Nusabook",
      paymentMethod: nextPaymentMethod,
      expiryMinutes: remainingMins,
    });

    const now = new Date().toISOString();
    const { error: updateErr } = await (supabase.from("bookings") as any)
      .update({
        payment_method: newInvoice.paymentMethod || nextPaymentMethod,
        payment_reference: newInvoice.invoiceId,
        updated_at: now,
      })
      .eq("id", dbBooking.id)
      .eq("payment_status", "UNPAID");

    if (updateErr) {
      return NextResponse.json(
        { success: false, error: updateErr.message },
        { status: 500 }
      );
    }

    await (supabase.from("payments") as any)
      .update({
        payment_method: newInvoice.paymentMethod || nextPaymentMethod,
        external_id: newInvoice.invoiceId,
        payment_reference: newInvoice.invoiceId,
        qris_url: newInvoice.qrCodeUrl || null,
        checkout_url: newInvoice.paymentUrl || null,
        instructions: newInvoice.instructions || [],
        updated_at: now,
      })
      .eq("booking_id", dbBooking.id)
      .eq("status", "UNPAID");

    await (supabase.from("payment_logs") as any).insert({
      booking_id: dbBooking.id,
      order_code: bookingCode,
      reference_id: newInvoice.invoiceId,
      event_type: "METHOD_CHANGED",
      provider: gateway.name,
      http_status: 200,
      raw_payload: newInvoice,
      notes: `Payment method updated to ${nextPaymentMethod}`,
    });

    return NextResponse.json({
      success: true,
      message: "Metode pembayaran dan tagihan gateway berhasil diperbarui.",
      payment_method: newInvoice.paymentMethod || nextPaymentMethod,
      invoice: {
        ...newInvoice,
        bookingCode,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memperbarui metode pembayaran." },
      { status: 500 }
    );
  }
}
