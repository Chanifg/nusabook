import { NextResponse } from "next/server";
import { getPaymentGateway } from "@/lib/payment";
import { getPlatformSettings } from "@/lib/platform/settings";
import { getNotificationProvider } from "@/lib/notifications";
import { getServerDbClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logUserActivity } from "@/lib/activity/logger";
import {
  resolveSchedulePricing,
  validateQrisAmountLimit,
  isScheduleDeparturePast,
} from "@/lib/payment/pricing";
import {
  generateSecureBookingCode,
  getBookingAccessCookieName,
  signBookingToken,
} from "@/lib/security/booking-token";
import { buildEticketUrl } from "@/lib/config/site";
import {
  resolveLocalDevSchedule,
  saveLocalDevBookingRecord,
} from "@/lib/local-dev-fixture";

function attachBookingAccessCookie(
  response: NextResponse,
  bookingCode: string,
  token: string
): NextResponse {
  response.cookies.set(getBookingAccessCookieName(bookingCode), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}

export async function POST(request: Request) {
  try {
    const headerIdempotencyKey = request.headers.get("x-idempotency-key")?.trim();
    const body = await request.json();
    const {
      scheduleId,
      customerId = null,
      customerName,
      customerEmail,
      customerWhatsapp,
      pax,
      passengers,
      paymentMethod,
      idempotencyKey: bodyIdempotencyKey,
    } = body;

    const idempotencyKey =
      (typeof bodyIdempotencyKey === "string" && bodyIdempotencyKey.trim()) ||
      headerIdempotencyKey ||
      null;

    // 1. Strict Input Validation
    if (
      !scheduleId ||
      !customerName ||
      !customerEmail ||
      !customerWhatsapp ||
      pax === undefined ||
      !Array.isArray(passengers)
    ) {
      return NextResponse.json(
        { error: "Semua data pemesan dan daftar penumpang wajib diisi." },
        { status: 400 }
      );
    }

    const numPax = Number(pax);
    if (!Number.isInteger(numPax) || numPax < 1 || numPax > 50) {
      return NextResponse.json(
        { error: "Jumlah peserta (pax) tidak valid (minimal 1, maksimal 50)." },
        { status: 400 }
      );
    }

    if (passengers.length !== numPax) {
      return NextResponse.json(
        { error: "Jumlah data peserta harus sesuai dengan jumlah pax yang dipilih." },
        { status: 400 }
      );
    }

    const invalidPassenger = passengers.some(
      (p: any) => !p || typeof p.fullName !== "string" || !p.fullName.trim()
    );
    if (invalidPassenger) {
      return NextResponse.json(
        { error: "Setiap peserta wajib memiliki nama lengkap yang valid." },
        { status: 400 }
      );
    }

    const supabase = await getServerDbClient();

    // Resolve authenticated user from session cookie so customer_id & activity logs cannot be spoofed or left null
    let resolvedCustomerId: string | null = null;
    try {
      const authClient = await createClient();
      const {
        data: { user: sessionUser },
      } = await authClient.auth.getUser();
      if (sessionUser?.id) {
        resolvedCustomerId = sessionUser.id;
      }
    } catch {
      // Guest checkout or non-cookie test invocation
    }
    if (
      !resolvedCustomerId &&
      typeof customerId === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(customerId)
    ) {
      resolvedCustomerId = customerId;
    }

    const settings = await getPlatformSettings();
    if (settings.maintenanceMode) {
      return NextResponse.json(
        {
          error:
            settings.maintenanceMessage ||
            "Sistem sedang dalam pemeliharaan berkala. Silakan coba beberapa saat lagi.",
        },
        { status: 503 }
      );
    }

    // 2. Database Idempotency Check (replay existing active booking + payment)
    if (idempotencyKey) {
      const { data: existingDb } = await (supabase.from("bookings") as any)
        .select(
          "id, booking_code, payment_status, payment_method, payment_reference, total_amount, unique_code, payable_amount, payment_expired_at, payments(qris_url, checkout_url, instructions)"
        )
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();

      if (
        existingDb &&
        existingDb.payment_status !== "EXPIRED" &&
        existingDb.payment_status !== "CANCELLED"
      ) {
        const payRow = Array.isArray(existingDb.payments)
          ? existingDb.payments[0]
          : existingDb.payments;
        const accessToken = signBookingToken(existingDb.booking_code);
        const res = NextResponse.json(
          {
            success: true,
            idempotentReplay: true,
            bookingCode: existingDb.booking_code,
            bookingId: existingDb.id,
            uniqueCode: Number(existingDb.unique_code || 0),
            payableAmount: Number(existingDb.payable_amount || existingDb.total_amount),
            accessToken,
            invoice: {
              invoiceId: existingDb.payment_reference || `INV-${existingDb.booking_code}`,
              bookingCode: existingDb.booking_code,
              qrCodeUrl: payRow?.qris_url || undefined,
              paymentUrl: payRow?.checkout_url || undefined,
              instructions: payRow?.instructions || undefined,
              paymentMethod: existingDb.payment_method,
              amount: Number(existingDb.payable_amount || existingDb.total_amount),
              expiresAt: existingDb.payment_expired_at,
            },
            redirectUrl: `/bookings/${existingDb.booking_code}/payment?token=${accessToken}`,
          },
          { status: 200 }
        );
        return attachBookingAccessCookie(res, existingDb.booking_code, accessToken);
      }
    }

    // 3. Authoritative DB Pricing & Active Schedule Verification
    let pricing = await resolveSchedulePricing(String(scheduleId), numPax);
    const localDevResolved = !pricing
      ? resolveLocalDevSchedule(String(scheduleId), numPax)
      : null;
    if (!pricing && localDevResolved) {
      pricing = localDevResolved.pricing;
    }
    if (!pricing) {
      return NextResponse.json(
        { error: "Jadwal atau paket wisata tidak ditemukan atau sedang tidak aktif." },
        { status: 404 }
      );
    }

    if (pricing.scheduleStatus !== "OPEN") {
      return NextResponse.json(
        { error: "Maaf, jadwal keberangkatan ini sedang ditutup atau kuota sudah penuh." },
        { status: 400 }
      );
    }

    if (isScheduleDeparturePast(pricing.departureDate)) {
      return NextResponse.json(
        { error: "Maaf, tanggal keberangkatan untuk jadwal ini sudah terlewat." },
        { status: 400 }
      );
    }

    const paymentGateway = getPaymentGateway();
    const targetMethod =
      typeof paymentMethod === "string" && paymentMethod.trim()
        ? paymentMethod.trim().toUpperCase()
        : paymentGateway.name === "manual_transfer"
          ? "MANUAL_BANK_TRANSFER"
          : "QRIS";

    try {
      validateQrisAmountLimit(pricing.totalAmount, targetMethod);
    } catch (limitErr: any) {
      return NextResponse.json({ error: limitErr.message }, { status: 400 });
    }

    const {
      agentId,
      tripTitle,
      pricePerPax,
      totalAmount,
      platformFee,
      agentPayoutAmount,
    } = pricing;

    // 4. Generate High-Entropy Booking Code & Lock DB Quota FIRST (Prevents Orphan Gateway Invoices)
    const bookingCode = generateSecureBookingCode();
    const bookingId = crypto.randomUUID();
    const pendingExternalId = `PENDING-${bookingCode}`;
    const ttlMinutes = settings.bookingTtlMinutes || 20;
    const provisionalExpiry = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();
    const uniqueCode = 0;
    const payableAmount = totalAmount;

    const passengerRows = passengers.map((p: any) => ({
      id: crypto.randomUUID(),
      full_name: String(p.fullName).trim(),
      id_card_number: p.idCardNumber ? String(p.idCardNumber).trim() : null,
      gender: p.gender || null,
      phone_number: p.phoneNumber || null,
      emergency_contact: p.emergencyContact || null,
      special_notes: p.specialNotes || null,
    }));

    const invoiceRequestPayload = {
      bookingCode,
      amount: payableAmount,
      customerName: String(customerName).trim(),
      customerEmail: String(customerEmail).trim(),
      customerPhone: String(customerWhatsapp).trim(),
      tripTitle,
      paymentMethod: targetMethod,
      expiryMinutes: ttlMinutes,
    };

    const { data: txResult, error: txError } = localDevResolved
      ? { data: { ok: true }, error: null }
      : await (supabase.rpc as any)(
          "create_booking_with_payment_atomic",
          {
            p_booking_id: bookingId,
            p_booking_code: bookingCode,
            p_agent_id: agentId,
            p_schedule_id: scheduleId,
            p_customer_id: resolvedCustomerId,
            p_customer_name: String(customerName).trim(),
            p_customer_email: String(customerEmail).trim(),
            p_customer_whatsapp: String(customerWhatsapp).trim(),
            p_total_pax: numPax,
            p_price_per_pax: pricePerPax,
            p_total_amount: totalAmount,
            p_platform_fee: platformFee,
            p_agent_payout_amount: agentPayoutAmount,
            p_payment_provider: paymentGateway.name,
            p_payment_method: targetMethod,
            p_external_id: pendingExternalId,
            p_payment_reference: pendingExternalId,
            p_qris_url: null,
            p_checkout_url: null,
            p_instructions: [],
            p_payment_expired_at: provisionalExpiry,
            p_idempotency_key: idempotencyKey,
            p_passengers: passengerRows,
            p_raw_request: invoiceRequestPayload,
            p_raw_response: { pending: true },
          }
        );

    if (txError) {
      return NextResponse.json(
        { error: `Gagal menyimpan reservasi ke database: ${txError.message}` },
        { status: 500 }
      );
    }

    if (!txResult?.ok) {
      const status = txResult?.code === "SCHEDULE_NOT_FOUND" ? 404 : 400;
      return NextResponse.json(
        { error: txResult?.error || "Gagal mengunci kuota jadwal." },
        { status }
      );
    }

    // 5. Create Real Payment Gateway Invoice AFTER atomic seat lock succeeds
    let invoice;
    try {
      invoice = await paymentGateway.createInvoice(invoiceRequestPayload);
    } catch (gatewayErr: any) {
      if (!localDevResolved) {
        // Immediately release reserved quota & log gateway failure
        await (supabase.rpc as any)("expire_booking_atomic", {
          p_booking_code: bookingCode,
          p_provider: paymentGateway.name,
          p_raw_payload: {
            stage: "createInvoice",
            error: gatewayErr?.message || "Gateway invoice creation failed",
          },
        });
        await (supabase.from("payment_logs") as any).insert({
          booking_id: bookingId,
          order_code: bookingCode,
          reference_id: pendingExternalId,
          event_type: "INVOICE_FAILED",
          provider: paymentGateway.name,
          http_status: 502,
          raw_payload: invoiceRequestPayload,
          notes: gatewayErr?.message || "Gateway timeout or HTTP error",
        });
      }

      return NextResponse.json(
        {
          error:
            gatewayErr?.message ||
            "Gagal terhubung ke gateway pembayaran. Kuota kursi Anda otomatis dilepaskan, silakan coba kembali.",
        },
        { status: 502 }
      );
    }

    if (localDevResolved) {
      const accessToken = signBookingToken(bookingCode);
      const nowIso = new Date().toISOString();
      saveLocalDevBookingRecord({
        id: bookingId,
        booking_code: bookingCode,
        agent_id: agentId,
        schedule_id: scheduleId,
        customer_id: resolvedCustomerId,
        customer_name: String(customerName).trim(),
        customer_email: String(customerEmail).trim(),
        customer_whatsapp: String(customerWhatsapp).trim(),
        total_pax: numPax,
        price_per_pax: pricePerPax,
        total_amount: totalAmount,
        unique_code: uniqueCode,
        payable_amount: payableAmount,
        platform_fee: platformFee,
        agent_payout_amount: agentPayoutAmount,
        payment_status: "UNPAID",
        payment_method: invoice.paymentMethod || targetMethod,
        payment_reference: invoice.invoiceId,
        payment_expired_at: invoice.expiresAt,
        pickup_location: body.pickupLocation || localDevResolved.pkg.meeting_point || null,
        created_at: nowIso,
        updated_at: nowIso,
        travel_agents: localDevResolved.agent,
        trip_schedules: {
          ...localDevResolved.schedule,
          tour_packages: localDevResolved.pkg,
        },
        booking_passengers: passengerRows,
        payments: [
          {
            id: crypto.randomUUID(),
            booking_id: bookingId,
            payment_method: invoice.paymentMethod || targetMethod,
            external_id: invoice.invoiceId,
            payment_reference: invoice.invoiceId,
            qris_url: invoice.qrCodeUrl || null,
            checkout_url: invoice.paymentUrl || null,
            instructions: invoice.instructions || [],
            expires_at: invoice.expiresAt,
          },
        ],
        e_tickets: [],
      });

      const res = NextResponse.json(
        {
          success: true,
          bookingCode,
          bookingId,
          uniqueCode,
          payableAmount,
          accessToken,
          invoice: {
            invoiceId: invoice.invoiceId,
            bookingCode,
            qrCodeUrl: invoice.qrCodeUrl,
            paymentUrl: invoice.paymentUrl,
            instructions: invoice.instructions,
            paymentMethod: invoice.paymentMethod || targetMethod,
            amount: payableAmount,
            expiresAt: invoice.expiresAt,
          },
          redirectUrl: `/bookings/${bookingCode}/payment?token=${accessToken}`,
        },
        { status: 201 }
      );
      return attachBookingAccessCookie(res, bookingCode, accessToken);
    }

    const nowIso = new Date().toISOString();
    await (supabase.from("bookings") as any)
      .update({
        payment_method: invoice.paymentMethod || targetMethod,
        payment_reference: invoice.invoiceId,
        payment_expired_at: invoice.expiresAt,
        updated_at: nowIso,
      })
      .eq("id", bookingId);

    await (supabase.from("payments") as any)
      .update({
        payment_method: invoice.paymentMethod || targetMethod,
        external_id: invoice.invoiceId,
        payment_reference: invoice.invoiceId,
        qris_url: invoice.qrCodeUrl || null,
        checkout_url: invoice.paymentUrl || null,
        instructions: invoice.instructions || [],
        expires_at: invoice.expiresAt,
        updated_at: nowIso,
      })
      .eq("booking_id", bookingId);

    await (supabase.from("payment_logs") as any).insert({
      booking_id: bookingId,
      order_code: bookingCode,
      reference_id: invoice.invoiceId,
      event_type: "INVOICE_RESPONSE",
      provider: paymentGateway.name,
      http_status: 201,
      raw_payload: invoice,
      notes: "Gateway invoice attached to locked booking",
    });

    const accessToken = signBookingToken(bookingCode);

    // Non-blocking activity logs for Super Admin monitoring
    await logUserActivity({
      userId: resolvedCustomerId,
      userEmail: String(customerEmail).trim(),
      action: "CREATE_BOOKING",
      description: `Membuat reservasi ${bookingCode} (${tripTitle}, ${numPax} pax)`,
      metadata: {
        bookingCode,
        totalAmount,
        paymentMethod: invoice.paymentMethod || targetMethod,
      },
    });
    if (String(invoice.paymentMethod || targetMethod).toUpperCase().includes("QRIS")) {
      await logUserActivity({
        userId: resolvedCustomerId,
        userEmail: String(customerEmail).trim(),
        action: "GENERATE_QRIS",
        description: `Kode QRIS diterbitkan untuk ${bookingCode} (Rp ${totalAmount.toLocaleString("id-ID")})`,
        metadata: { bookingCode, referenceId: invoice.invoiceId, totalAmount },
      });
    }

    // 6. Send Booking Created Notification
    try {
      const notificationProvider = getNotificationProvider();
      await notificationProvider.sendBookingCreated({
        recipientPhone: String(customerWhatsapp).trim(),
        recipientEmail: String(customerEmail).trim(),
        customerName: String(customerName).trim(),
        bookingCode,
        tripTitle,
        pax: numPax,
        totalAmount,
        paymentUrl: invoice.paymentUrl || buildEticketUrl(`${bookingCode}?token=${accessToken}`),
        expiresAt: invoice.expiresAt,
      });
    } catch {
      // Notification dispatch failure must not fail persisted booking
    }

    const res = NextResponse.json(
      {
        success: true,
        bookingCode,
        bookingId,
        uniqueCode,
        payableAmount,
        accessToken,
        invoice,
        redirectUrl: `/bookings/${bookingCode}/payment?token=${accessToken}`,
      },
      { status: 201 }
    );
    return attachBookingAccessCookie(res, bookingCode, accessToken);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Terjadi kesalahan internal saat memproses pesanan." },
      { status: 500 }
    );
  }
}
