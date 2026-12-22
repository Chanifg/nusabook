import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { getServerDbClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const guard = await requireSuperAdmin();
    if (!guard.ok) return guard.response;

    const supabase = await getServerDbClient();
    const { data: rows, error } = await (supabase.from("travel_agents") as any)
      .select(
        "id, business_name, slug, city, whatsapp_number, is_verified, is_active, created_at, profiles!travel_agents_owner_id_fkey(full_name)"
      )
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json(
        { success: false, error: `Gagal memuat daftar agen: ${error.message}` },
        { status: 500 }
      );
    }

    const agentIds = (rows || []).map((a: any) => a.id);
    const packageCounts = new Map<string, number>();
    const bookingCounts = new Map<string, number>();

    if (agentIds.length > 0) {
      const [{ data: pkgRows }, { data: bookingRows }] = await Promise.all([
        (supabase.from("tour_packages") as any)
          .select("agent_id")
          .in("agent_id", agentIds)
          .is("deleted_at", null),
        (supabase.from("bookings") as any)
          .select("agent_id")
          .in("agent_id", agentIds),
      ]);

      for (const p of pkgRows || []) {
        packageCounts.set(p.agent_id, (packageCounts.get(p.agent_id) || 0) + 1);
      }
      for (const b of bookingRows || []) {
        bookingCounts.set(b.agent_id, (bookingCounts.get(b.agent_id) || 0) + 1);
      }
    }

    const agents = (rows || []).map((a: any) => ({
      id: a.id,
      businessName: a.business_name,
      slug: a.slug,
      ownerName: a.profiles?.full_name || "Pemilik Agen",
      ownerPhone: a.whatsapp_number || "-",
      city: a.city || "-",
      province: "Indonesia",
      joinedDate: a.created_at,
      isVerified: Boolean(a.is_verified),
      isActive: Boolean(a.is_active),
      packageCount: packageCounts.get(a.id) || 0,
      totalBooking: bookingCounts.get(a.id) || 0,
    }));

    return NextResponse.json({ success: true, agents });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat data mitra agen." },
      { status: 500 }
    );
  }
}
