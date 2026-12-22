import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { getServerDbClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const guard = await requireSuperAdmin();
    if (!guard.ok) return guard.response;

    const supabase = await getServerDbClient();
    const { data: rows, error } = await (supabase.from("bookings") as any)
      .select(
        "id, booking_code, schedule_id, customer_name, customer_email, customer_whatsapp, total_pax, total_amount, payment_status, payment_reference, paid_at, payment_expired_at, updated_at, travel_agents(business_name), trip_schedules(departure_date, total_quota, reserved_quota, booked_quota, tour_packages(title))"
      )
      .eq("payment_status", "PAID_AFTER_EXPIRED")
      .order("updated_at", { ascending: false });

    if (error) {
      return NextResponse.json(
        { success: false, error: `Gagal memuat data database: ${error.message}` },
        { status: 500 }
      );
    }

    const bookings = (rows || []).map((r: any) => {
      const sch = r.trip_schedules;
      const remainingQuota = sch
        ? Math.max(
            0,
            Number(sch.total_quota || 0) -
              Number(sch.reserved_quota || 0) -
              Number(sch.booked_quota || 0)
          )
        : null;
      return {
        bookingCode: r.booking_code,
        scheduleId: r.schedule_id,
        customerName: r.customer_name,
        customerEmail: r.customer_email,
        customerWhatsapp: r.customer_whatsapp,
        totalPax: Number(r.total_pax || 1),
        totalAmount: Number(r.total_amount || 0),
        paymentStatus: r.payment_status,
        paymentReference: r.payment_reference || "-",
        paidAt: r.paid_at,
        expiredAt: r.payment_expired_at,
        tripTitle: sch?.tour_packages?.title || "Paket Wisata Nusabook",
        agentName: r.travel_agents?.business_name || "Mitra Travel",
        remainingQuota,
      };
    });

    return NextResponse.json({
      success: true,
      bookings,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat transaksi bermasalah." },
      { status: 500 }
    );
  }
}
