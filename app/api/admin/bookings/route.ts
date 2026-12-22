import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { getServerDbClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  try {
    const guard = await requireSuperAdmin();
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const statusFilter = (searchParams.get("status") || "ALL").toUpperCase();
    const searchQ = (searchParams.get("q") || "").trim().toLowerCase();

    const supabase = await getServerDbClient();
    let query = (supabase.from("bookings") as any)
      .select(
        "id, booking_code, customer_name, customer_email, customer_whatsapp, total_pax, total_amount, platform_fee, agent_payout_amount, payment_status, payment_method, payment_reference, payment_proof_url, payment_proof_uploaded_at, payment_rejection_reason, payment_expired_at, paid_at, created_at, travel_agents(business_name), trip_schedules(departure_date, tour_packages(title)), booking_passengers(id), e_tickets(ticket_code)"
      )
      .order("created_at", { ascending: false })
      .limit(100);

    if (statusFilter !== "ALL") {
      query = query.eq("payment_status", statusFilter);
    }

    const { data: rows, error } = await query;
    if (error) {
      return NextResponse.json(
        { success: false, error: `Gagal memuat daftar pesanan: ${error.message}` },
        { status: 500 }
      );
    }

    const bookings = (rows || [])
      .map((r: any) => {
        const ticketRow = Array.isArray(r.e_tickets) ? r.e_tickets[0] : r.e_tickets;
        return {
          id: r.id,
          bookingCode: r.booking_code,
          customerName: r.customer_name,
          customerEmail: r.customer_email,
          customerWhatsapp: r.customer_whatsapp,
          totalPax: Number(r.total_pax || 1),
          totalAmount: Number(r.total_amount || 0),
          platformFee: Number(r.platform_fee || 0),
          agentPayoutAmount: Number(r.agent_payout_amount || 0),
          paymentStatus: r.payment_status,
          paymentMethod: r.payment_method || "QRIS",
          paymentReference: r.payment_reference || "-",
          paymentProofUrl: r.payment_proof_url || null,
          paymentProofUploadedAt: r.payment_proof_uploaded_at || null,
          paymentRejectionReason: r.payment_rejection_reason || null,
          expiredAt: r.payment_expired_at,
          paidAt: r.paid_at,
          createdAt: r.created_at,
          agentName: r.travel_agents?.business_name || "Mitra Nusabook",
          tripTitle: r.trip_schedules?.tour_packages?.title || "Paket Wisata",
          departureDate: r.trip_schedules?.departure_date || "-",
          passengerCount: Array.isArray(r.booking_passengers) ? r.booking_passengers.length : 0,
          ticketCode: ticketRow?.ticket_code || null,
        };
      })
      .filter((b: any) => {
        if (!searchQ) return true;
        return (
          b.bookingCode.toLowerCase().includes(searchQ) ||
          b.customerName.toLowerCase().includes(searchQ) ||
          b.agentName.toLowerCase().includes(searchQ) ||
          b.tripTitle.toLowerCase().includes(searchQ)
        );
      });

    return NextResponse.json({ success: true, bookings });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat manajemen pesanan." },
      { status: 500 }
    );
  }
}
