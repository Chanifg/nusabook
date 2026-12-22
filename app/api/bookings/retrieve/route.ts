import { NextResponse } from "next/server";
import { getServerDbClient } from "@/lib/supabase/admin";
import { expireBookingIfNeeded } from "@/lib/bookings/expiration";
import {
  getBookingAccessCookieName,
  signBookingToken,
} from "@/lib/security/booking-token";
import { matchesBookingContact } from "@/lib/bookings/retrieve-helper";
import { getLocalDevBookingRecord } from "@/lib/local-dev-fixture";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const cleanCode = String(body?.bookingCode || "")
      .trim()
      .toUpperCase();
    const cleanContact = String(body?.contact || "").trim();

    if (!cleanCode || cleanCode.length < 6) {
      return NextResponse.json(
        { success: false, error: "Mohon masukkan kode reservasi yang valid." },
        { status: 400 }
      );
    }

    if (!cleanContact || cleanContact.length < 5) {
      return NextResponse.json(
        {
          success: false,
          error: "Mohon masukkan alamat email atau nomor WhatsApp yang dipakai saat memesan.",
        },
        { status: 400 }
      );
    }

    await expireBookingIfNeeded(cleanCode);

    const supabase = await getServerDbClient();
    const { data: dbBooking, error } = await (supabase.from("bookings") as any)
      .select("id, booking_code, customer_email, customer_whatsapp, payment_status")
      .eq("booking_code", cleanCode)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { success: false, error: "Gagal memeriksa data pesanan. Silakan coba sesaat lagi." },
        { status: 500 }
      );
    }

    const booking = dbBooking || getLocalDevBookingRecord(cleanCode);

    if (!booking || !matchesBookingContact(booking, cleanContact)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Pesanan tidak ditemukan atau email/nomor WhatsApp tidak sesuai dengan data pemesan.",
        },
        { status: 404 }
      );
    }

    const token = signBookingToken(booking.booking_code);
    const needsPaymentStep =
      booking.payment_status === "UNPAID" ||
      booking.payment_status === "WAITING_VERIFICATION";
    const redirectUrl = needsPaymentStep
      ? `/bookings/${encodeURIComponent(booking.booking_code)}/payment?token=${encodeURIComponent(token)}`
      : `/bookings/${encodeURIComponent(booking.booking_code)}?token=${encodeURIComponent(token)}`;

    const response = NextResponse.json({
      success: true,
      bookingCode: booking.booking_code,
      paymentStatus: booking.payment_status,
      redirectUrl,
    });

    response.cookies.set(getBookingAccessCookieName(booking.booking_code), token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: err?.message || "Terjadi kendala saat mencari pesanan Anda.",
      },
      { status: 500 }
    );
  }
}
