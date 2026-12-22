import { NextResponse } from "next/server";
import {
  createAdminServiceClient,
  requireSuperAdmin,
} from "@/lib/admin/auth";
import { createClient } from "@/lib/supabase/server";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    const { id } = await params;
    const serviceDb = createAdminServiceClient();
    const db = serviceDb || (await createClient());

    const [profileRes, bookingsRes, logsRes, agentRes] = await Promise.all([
      (db.from("profiles") as any)
        .select("id, full_name, phone_number, role, verification_status, verification_notes, verified_at, created_at")
        .eq("id", id)
        .maybeSingle(),
      (db.from("bookings") as any)
        .select(
          "id, booking_code, customer_name, customer_email, total_pax, total_amount, payment_status, payment_method, payment_reference, payment_expired_at, paid_at, created_at, payments(external_id, payment_method, amount, status, qris_url, expires_at, paid_at), trip_schedules(departure_date, tour_packages(title))"
        )
        .eq("customer_id", id)
        .order("created_at", { ascending: false })
        .limit(50),
      (db.from("user_activity_logs") as any)
        .select("id, user_id, user_email, action, description, metadata, created_at")
        .eq("user_id", id)
        .order("created_at", { ascending: false })
        .limit(50),
      (db.from("travel_agents") as any)
        .select("id, business_name, slug, city, is_verified, is_active, created_at")
        .eq("owner_id", id)
        .maybeSingle(),
    ]);

    if (!profileRes.data) {
      return NextResponse.json(
        { success: false, error: "Profil pengguna tidak ditemukan." },
        { status: 404 }
      );
    }

    let authEmail: string | null = null;
    let emailConfirmedAt: string | null = null;
    if (serviceDb) {
      try {
        const { data: authUser } = await serviceDb.auth.admin.getUserById(id);
        authEmail = authUser?.user?.email || null;
        emailConfirmedAt = authUser?.user?.email_confirmed_at || null;
      } catch {
        // Optional auth metadata lookup
      }
    }

    const bookings = (bookingsRes.data || []).map((b: any) => {
      const pay = Array.isArray(b.payments) ? b.payments[0] : b.payments;
      return {
        id: b.id,
        bookingCode: b.booking_code,
        tripTitle: b.trip_schedules?.tour_packages?.title || "Paket Wisata Nusantara",
        departureDate: b.trip_schedules?.departure_date || null,
        totalPax: Number(b.total_pax || 1),
        totalAmount: Number(b.total_amount || 0),
        paymentStatus: b.payment_status,
        paymentMethod: b.payment_method || pay?.payment_method || "-",
        paymentReference: b.payment_reference || pay?.external_id || null,
        hasQrisUrl: Boolean(pay?.qris_url),
        paidAt: b.paid_at || pay?.paid_at || null,
        createdAt: b.created_at,
      };
    });

    return NextResponse.json({
      success: true,
      readOnly: true,
      user: {
        id: profileRes.data.id,
        fullName: profileRes.data.full_name,
        email: authEmail || bookingsRes.data?.[0]?.customer_email || "-",
        emailConfirmedAt,
        phoneNumber: profileRes.data.phone_number,
        role: profileRes.data.role,
        verificationStatus: profileRes.data.verification_status || "PENDING",
        verificationNotes: profileRes.data.verification_notes || null,
        verifiedAt: profileRes.data.verified_at || null,
        createdAt: profileRes.data.created_at,
        agentProfile: agentRes.data || null,
      },
      bookings,
      activityLogs: logsRes.data || [],
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat detail user." },
      { status: 500 }
    );
  }
}
