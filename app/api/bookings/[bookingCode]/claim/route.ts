import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth/guards";
import { getServerDbClient } from "@/lib/supabase/admin";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ bookingCode: string }> }
) {
  try {
    const auth = await requireAuthenticatedUser();
    if (!auth.ok) return auth.response;

    const { bookingCode } = await params;
    const supabase = await getServerDbClient();

    const { data: booking, error } = await (supabase.from("bookings") as any)
      .select(
        "id, booking_code, customer_id, customer_email, total_pax, total_amount, payment_status, created_at, travel_agents(business_name, slug), trip_schedules(departure_date, tour_packages(title, slug, meeting_point)), e_tickets(ticket_code)"
      )
      .eq("booking_code", bookingCode)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { success: false, error: `Gagal memeriksa pesanan: ${error.message}` },
        { status: 500 }
      );
    }

    if (!booking) {
      return NextResponse.json(
        { success: false, error: "Kode pesanan tidak ditemukan." },
        { status: 404 }
      );
    }

    const emailMatch =
      auth.user.email &&
      booking.customer_email &&
      auth.user.email.toLowerCase() === String(booking.customer_email).toLowerCase();

    if (booking.customer_id && booking.customer_id !== auth.user.id) {
      return NextResponse.json(
        { success: false, error: "Pesanan ini sudah terdaftar pada akun lain." },
        { status: 403 }
      );
    }

    if (!booking.customer_id && !emailMatch) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Email akun Anda tidak cocok dengan email pemesan pada kode booking ini.",
        },
        { status: 403 }
      );
    }

    if (!booking.customer_id) {
      await (supabase.from("bookings") as any)
        .update({ customer_id: auth.user.id, updated_at: new Date().toISOString() })
        .eq("id", booking.id)
        .is("customer_id", null);
    }

    const ticketRow = Array.isArray(booking.e_tickets)
      ? booking.e_tickets[0]
      : booking.e_tickets;

    return NextResponse.json({
      success: true,
      booking: {
        bookingCode: booking.booking_code,
        tripTitle: booking.trip_schedules?.tour_packages?.title || "Paket Wisata Nusantara",
        operatorName: booking.travel_agents?.business_name || "Mitra Travel Nusabook",
        departureDate: booking.trip_schedules?.departure_date || "",
        meetingPoint: booking.trip_schedules?.tour_packages?.meeting_point || "-",
        totalPax: Number(booking.total_pax || 1),
        totalAmount: Number(booking.total_amount || 0),
        paymentStatus: booking.payment_status,
        ticketCode: ticketRow?.ticket_code || null,
        agentSlug: booking.travel_agents?.slug || "",
        packageSlug: booking.trip_schedules?.tour_packages?.slug || "",
        createdAt: booking.created_at,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal menautkan pesanan." },
      { status: 500 }
    );
  }
}
