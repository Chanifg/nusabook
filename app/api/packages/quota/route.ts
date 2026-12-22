import { NextResponse } from "next/server";
import { getServerDbClient } from "@/lib/supabase/admin";
import { getJakartaTodayDateString } from "@/lib/payment/pricing";

export async function GET() {
  try {
    const supabase = await getServerDbClient();
    const today = getJakartaTodayDateString();

    const [{ data: rows, error }, { data: reviewRows }] = await Promise.all([
      (supabase.from("tour_packages") as any)
        .select(
          "id, slug, title, category, duration_days, duration_nights, destination_city, meeting_point, thumbnail_url, gallery_urls, facilities_included, is_published, deleted_at, travel_agents!inner(id, business_name, slug, is_verified, is_active), trip_schedules(id, departure_date, return_date, total_quota, reserved_quota, booked_quota, price_per_pax, status, deleted_at)"
        )
        .eq("is_published", true)
        .is("deleted_at", null)
        .eq("travel_agents.is_active", true),
      (supabase.from("trip_reviews") as any)
        .select("package_id, rating")
        .eq("is_verified", true),
    ]);

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    const reviewStatsMap: Record<string, { sum: number; count: number }> = {};
    for (const r of reviewRows || []) {
      const pid = String(r.package_id || "");
      if (!pid) continue;
      if (!reviewStatsMap[pid]) reviewStatsMap[pid] = { sum: 0, count: 0 };
      reviewStatsMap[pid].sum += Number(r.rating || 5);
      reviewStatsMap[pid].count += 1;
    }

    const packageQuotas: Record<string, any> = {};
    const scheduleQuotas: Record<string, any> = {};
    const packagesList: any[] = [];

    for (const pkg of rows || []) {
      const activeSchedules = (pkg.trip_schedules || [])
        .filter((s: any) => !s.deleted_at)
        .sort((a: any, b: any) =>
          String(a.departure_date).localeCompare(String(b.departure_date))
        );

      for (const sch of activeSchedules) {
        const total = Number(sch.total_quota || 0);
        const reserved = Number(sch.reserved_quota || 0);
        const booked = Number(sch.booked_quota || 0);
        const available = Math.max(0, total - reserved - booked);
        const isSoldOut = available <= 0 || sch.status !== "OPEN";

        scheduleQuotas[sch.id] = {
          totalQuota: total,
          availableSeats: available,
          bookedQuota: booked,
          reservedQuota: reserved,
          isSoldOut,
          statusBadge: isSoldOut
            ? "Penuh (Sold Out)"
            : available <= 3
              ? `Sisa ${available} Kursi!`
              : `Tersedia ${available} Kursi`,
        };
      }

      const nextOpen =
        activeSchedules.find(
          (s: any) => s.status === "OPEN" && String(s.departure_date) >= today
        ) || activeSchedules[0];

      if (nextOpen) {
        const total = Number(nextOpen.total_quota || 0);
        const reserved = Number(nextOpen.reserved_quota || 0);
        const booked = Number(nextOpen.booked_quota || 0);
        const available = Math.max(0, total - reserved - booked);
        const isSoldOut = available <= 0 || nextOpen.status !== "OPEN";
        const occupancy = Math.min(
          100,
          Math.round(((total - available) / Math.max(1, total)) * 100)
        );

        const summary = {
          totalQuota: total,
          availableQuota: available,
          bookedQuota: booked,
          reservedQuota: reserved,
          isSoldOut,
          quotaLabel: isSoldOut
            ? "Kuota Penuh"
            : available <= 3
              ? `Sisa ${available} Kursi!`
              : `Tersisa ${available} Kursi Tersedia`,
          quotaStatus: isSoldOut ? "warning" : available <= 3 ? "urgent" : "safe",
          occupancyPercent: occupancy,
        };

        packageQuotas[pkg.slug] = summary;

        packagesList.push({
          id: pkg.id,
          slug: pkg.slug,
          title: pkg.title,
          category: pkg.category,
          categoryLabel: pkg.category === "private_trip" ? "Private Trip" : "Open Trip",
          durationDays: Number(pkg.duration_days || 1),
          durationNights: Number(pkg.duration_nights || 0),
          durationLabel:
            Number(pkg.duration_nights || 0) > 0
              ? `${pkg.duration_days} Hari ${pkg.duration_nights} Malam`
              : `${pkg.duration_days} Hari`,
          destinationCity: pkg.destination_city,
          locationDetails: pkg.meeting_point || pkg.destination_city,
          thumbnailUrl: pkg.thumbnail_url || "/images/trips/bromo-sunrise.jpg",
          galleryUrls: Array.isArray(pkg.gallery_urls) ? pkg.gallery_urls : [],
          thumbnailAlt: pkg.title,
          rating: reviewStatsMap[pkg.id]?.count
            ? Number((reviewStatsMap[pkg.id].sum / reviewStatsMap[pkg.id].count).toFixed(1))
            : 5.0,
          reviewCount: reviewStatsMap[pkg.id]?.count || 0,
          agentName: pkg.travel_agents?.business_name || "Mitra Nusabook",
          agentSlug: pkg.travel_agents?.slug || "",
          isVerified: Boolean(pkg.travel_agents?.is_verified),
          scheduleId: nextOpen.id,
          departureDateRaw: nextOpen.departure_date,
          facilitiesIncluded: Array.isArray(pkg.facilities_included) ? pkg.facilities_included : [],
          nextDepartureDate: new Date(nextOpen.departure_date).toLocaleDateString("id-ID", {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
          }),
          pricePerPax: Number(nextOpen.price_per_pax || 0),
          ...summary,
        });
      }
    }

    return NextResponse.json({
      success: true,
      packages: packageQuotas,
      schedules: scheduleQuotas,
      catalog: packagesList,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat kuota paket dari database." },
      { status: 500 }
    );
  }
}
