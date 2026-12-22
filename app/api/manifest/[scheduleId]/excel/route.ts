import { NextResponse } from "next/server";
import { isSuperAdminRole, requireAgentOwner } from "@/lib/auth/guards";
import { getServerDbClient } from "@/lib/supabase/admin";
import { generateManifestCsv, ManifestCsvItem } from "@/lib/manifest/csv-helper";
import { maskNik } from "@/lib/security/pdp-crypto";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ scheduleId: string }> }
) {
  try {
    const guard = await requireAgentOwner();
    if (!guard.ok) return guard.response;

    const { scheduleId } = await params;
    if (!scheduleId) {
      return NextResponse.json(
        { error: "Parameter scheduleId wajib diisi." },
        { status: 400 }
      );
    }

    const supabase = await getServerDbClient();

    // 1. Ambil jadwal keberangkatan dan pastikan milik agen terkait
    const { data: schedule, error: scheduleError } = await (supabase.from("trip_schedules") as any)
      .select("id, departure_date, return_date, package_id, deleted_at, tour_packages(id, title, slug, agent_id, deleted_at)")
      .eq("id", scheduleId)
      .is("deleted_at", null)
      .maybeSingle();

    if (scheduleError || !schedule) {
      return NextResponse.json(
        { error: "Jadwal keberangkatan tidak ditemukan." },
        { status: 404 }
      );
    }

    const pkg = schedule.tour_packages;
    if (!pkg || pkg.deleted_at || (!isSuperAdminRole(guard.role) && pkg.agent_id !== guard.agentId)) {
      return NextResponse.json(
        { error: "Akses ditolak: Anda bukan pemilik jadwal ini." },
        { status: 403 }
      );
    }

    // 3. Ambil seluruh pesanan berstatus PAID pada jadwal ini
    const { data: bookings, error: bookingsError } = await (supabase.from("bookings") as any)
      .select(`
        id,
        booking_code,
        payment_status,
        customer_name,
        customer_whatsapp,
        booking_passengers (
          id,
          full_name,
          gender,
          id_card_number,
          phone_number,
          emergency_contact,
          special_notes,
          is_checked_in,
          checked_in_at,
          created_at
        )
      `)
      .eq("schedule_id", scheduleId)
      .eq("payment_status", "PAID")
      .order("created_at", { ascending: true });

    if (bookingsError) {
      console.error("Gagal mengambil data pemesanan manifes:", bookingsError);
      return NextResponse.json(
        { error: "Gagal mengambil data pemesanan." },
        { status: 500 }
      );
    }

    // 4. Flatten data penumpang menjadi baris manifes terurut
    const manifestItems: ManifestCsvItem[] = [];
    let orderNum = 1;

    for (const booking of bookings || []) {
      const passengers = booking.booking_passengers || [];
      for (const p of passengers) {
        manifestItems.push({
          orderNumber: orderNum++,
          fullName: p.full_name,
          gender: p.gender,
          idCardNumber: p.id_card_number ? maskNik(String(p.id_card_number)) : "-",
          phoneNumber: p.phone_number || booking.customer_whatsapp,
          emergencyContact: p.emergency_contact,
          specialNotes: p.special_notes,
          bookingCode: booking.booking_code,
          paymentStatus: booking.payment_status,
          isCheckedIn: Boolean(p.is_checked_in),
          checkedInAt: p.checked_in_at || null,
        });
      }
    }

    const csvContent = generateManifestCsv(manifestItems);
    const filename = `manifes-${pkg.slug || "trip"}-${schedule.departure_date}.csv`;

    return new Response(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("Unhandled error saat ekspor excel manifes:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan internal pada server." },
      { status: 500 }
    );
  }
}
