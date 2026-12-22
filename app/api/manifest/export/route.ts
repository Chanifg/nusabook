import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasServiceRoleKey } from "@/lib/supabase/admin";
import { isSuperAdminRole, requireAgentOwner } from "@/lib/auth/guards";
import { maskNik } from "@/lib/security/pdp-crypto";
import { generateManifestCsv, ManifestCsvItem } from "@/lib/manifest/csv-helper";

export async function GET(request: Request) {
  try {
    const guard = await requireAgentOwner();
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(request.url);
    const scheduleId = searchParams.get("scheduleId") || "";

    if (!scheduleId) {
      return NextResponse.json(
        { error: "Parameter scheduleId wajib diisi." },
        { status: 400 }
      );
    }

    const csvItems: ManifestCsvItem[] = [];
    const supabase = hasServiceRoleKey() ? createAdminClient() : await createClient();

    if (!isSuperAdminRole(guard.role) && guard.agentId) {
      const { data: schedule } = await (supabase.from("trip_schedules") as any)
        .select("id, tour_packages!inner(agent_id)")
        .eq("id", scheduleId)
        .maybeSingle();

      if (schedule && schedule.tour_packages?.agent_id !== guard.agentId) {
        return NextResponse.json(
          { error: "Akses ditolak: Anda tidak berhak mengekspor manifes jadwal agen lain." },
          { status: 403 }
        );
      }
    }

    let query = (supabase.from("bookings") as any)
      .select(`
        id,
        booking_code,
        payment_status,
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
          checked_in_at
        )
      `)
      .eq("schedule_id", scheduleId)
      .eq("payment_status", "PAID")
      .order("created_at", { ascending: true });

    if (!isSuperAdminRole(guard.role) && guard.agentId) {
      query = query.eq("agent_id", guard.agentId);
    }

    const { data: bookings } = await query;

    if (bookings && bookings.length > 0) {
      let counter = 1;

      for (const b of bookings) {
        for (const p of b.booking_passengers || []) {
          csvItems.push({
            orderNumber: counter++,
            fullName: p.full_name,
            gender: p.gender,
            idCardNumber: p.id_card_number ? maskNik(String(p.id_card_number)) : "-",
            phoneNumber: p.phone_number || b.customer_whatsapp,
            emergencyContact: p.emergency_contact,
            specialNotes: p.special_notes,
            bookingCode: b.booking_code,
            paymentStatus: b.payment_status,
            isCheckedIn: Boolean(p.is_checked_in),
            checkedInAt: p.checked_in_at,
          });
        }
      }
    }

    // Generate CSV dengan UTF-8 BOM (\uFEFF)
    const csvContent = generateManifestCsv(csvItems);

    return new Response(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="manifes-peserta-${scheduleId}.csv"`,
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("Gagal meng-generate CSV manifes:", error);
    return NextResponse.json(
      { error: "Gagal membuat file export manifes CSV." },
      { status: 500 }
    );
  }
}
