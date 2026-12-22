import {
  createPublicReadClient,
  shouldAttemptSoftDeleteFilter,
  rememberSoftDeleteUnsupported,
} from "@/lib/supabase/public";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { getJakartaTodayDateString } from "@/lib/payment/pricing";
import { formatLocalDateKey } from "@/lib/date-utils";
import { CATALOG_PACKAGES } from "@/lib/catalog-data";

export { formatLocalDateKey };

function pickFacilityHighlights(facilities: string[], category: string): {
  vehicleType: string;
  facility: string;
} {
  const clean = facilities.map((f) => String(f || "").trim()).filter(Boolean);
  const transportMatch = clean.find((f) =>
    /jeep|kapal|phinisi|boat|speedboat|hiace|bus|transport|mobil|ferry|express/i.test(f)
  );
  const otherMatch = clean.find(
    (f) =>
      f !== transportMatch &&
      /tiket|asuransi|makan|guide|pemandu|hotel|homestay|snorkeling|dokumentasi/i.test(f)
  );

  const defaultTransport =
    category === "private_trip" ? "Transportasi Privat" : "Transportasi Wisata";
  const defaultFacility =
    clean[0] && clean[0] !== transportMatch ? clean[0] : "Pemandu & Tiket Resmi";

  return {
    vehicleType: transportMatch || defaultTransport,
    facility: otherMatch || defaultFacility,
  };
}

export interface ScheduleDetailSummary {
  scheduleId: string;
  packageSlug: string;
  agentSlug: string;
  agentBusinessName: string;
  tripTitle: string;
  thumbnailUrl: string;
  meetingPoint: string;
  departureDate: string;
  pricePerPax: number;
  totalQuota: number;
  availableSeats: number;
  isSoldOut: boolean;
}

export interface PublicCatalogItem {
  id: string;
  slug: string;
  title: string;
  category: string;
  categoryLabel: string;
  durationDays: number;
  durationNights: number;
  durationLabel: string;
  destinationCity: string;
  locationDetails: string;
  thumbnailUrl: string;
  galleryUrls: string[];
  thumbnailAlt: string;
  rating: number;
  reviewCount: number;
  agentName: string;
  agentSlug: string;
  isVerified: boolean;
  scheduleId: string;
  departureDateRaw: string;
  scheduleDates: string[];
  facilitiesIncluded: string[];
  nextDepartureDate: string;
  originalPrice?: number;
  pricePerPax: number;
  totalQuota: number;
  availableQuota: number;
  bookedQuota: number;
  reservedQuota: number;
  isSoldOut: boolean;
  quotaLabel: string;
  quotaStatus: "urgent" | "safe" | "warning";
  occupancyPercent: number;
  vehicleType: string;
  facility: string;
}

export async function fetchPublicCatalog(): Promise<{
  packages: Record<string, any>;
  schedules: Record<string, any>;
  scheduleDetails: Record<string, ScheduleDetailSummary>;
  catalog: PublicCatalogItem[];
}> {
  const today = getJakartaTodayDateString();
  const { url } = getSupabasePublicConfig();

  let rows: any[] = [];
  let reviewRows: any[] = [];

  if (url && !url.includes("placeholder-dev.supabase.co")) {
    try {
      const supabase = createPublicReadClient();
      let fetchedRows: any[] | null = null;

      if (shouldAttemptSoftDeleteFilter()) {
        const [primaryPkgRes, revRes] = await Promise.all([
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

        reviewRows = revRes.data || [];
        if (!primaryPkgRes.error) {
          fetchedRows = primaryPkgRes.data || [];
        } else if (
          /deleted_at|gallery_urls|does not exist/i.test(
            primaryPkgRes.error.message || ""
          )
        ) {
          rememberSoftDeleteUnsupported();
        }
      }

      if (fetchedRows === null) {
        const { data: legacyRows } = await (supabase.from("tour_packages") as any)
          .select(
            "id, slug, title, category, duration_days, duration_nights, destination_city, meeting_point, thumbnail_url, facilities_included, is_published, travel_agents!inner(id, business_name, slug, is_verified, is_active), trip_schedules(id, departure_date, return_date, total_quota, reserved_quota, booked_quota, price_per_pax, status)"
          )
          .eq("is_published", true)
          .eq("travel_agents.is_active", true);

        fetchedRows = legacyRows || [];
      }

      rows = fetchedRows || [];
    } catch {
      rows = [];
    }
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
  const scheduleDetails: Record<string, ScheduleDetailSummary> = {};
  const packagesMap = new Map<string, PublicCatalogItem>();

  for (const pkg of rows || []) {
    const activeSchedules = (pkg.trip_schedules || [])
      .filter((s: any) => !s.deleted_at)
      .sort((a: any, b: any) =>
        String(a.departure_date).localeCompare(String(b.departure_date))
      );

    const openUpcomingDates: string[] = [];

    for (const sch of activeSchedules) {
      const total = Number(sch.total_quota || 0);
      const reserved = Number(sch.reserved_quota || 0);
      const booked = Number(sch.booked_quota || 0);
      const available = Math.max(0, total - reserved - booked);
      const isSoldOut = available <= 0 || sch.status !== "OPEN";
      const dateStr = String(sch.departure_date || "").slice(0, 10);

      if (!isSoldOut && dateStr >= today) {
        openUpcomingDates.push(dateStr);
      }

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

      scheduleDetails[sch.id] = {
        scheduleId: sch.id,
        packageSlug: pkg.slug,
        agentSlug: pkg.travel_agents?.slug || "",
        agentBusinessName: pkg.travel_agents?.business_name || "Mitra Nusabook",
        tripTitle: pkg.title,
        thumbnailUrl: pkg.thumbnail_url || "/images/trips/bromo-sunrise.jpg",
        meetingPoint: pkg.meeting_point || pkg.destination_city || "",
        departureDate: dateStr,
        pricePerPax: Number(sch.price_per_pax || 0),
        totalQuota: total,
        availableSeats: available,
        isSoldOut,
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
      const primaryDateRaw = String(nextOpen.departure_date || "").slice(0, 10);
      const isSoldOut =
        available <= 0 || nextOpen.status !== "OPEN" || primaryDateRaw < today;
      const occupancy = Math.min(
        100,
        Math.round(((total - available) / Math.max(1, total)) * 100)
      );

      const summary = {
        totalQuota: total,
        availableQuota: isSoldOut ? 0 : available,
        bookedQuota: booked,
        reservedQuota: reserved,
        isSoldOut,
        quotaLabel: isSoldOut
          ? "Kuota Penuh"
          : available <= 3
            ? `Sisa ${available} Kursi!`
            : `Tersisa ${available} Kursi Tersedia`,
        quotaStatus: (isSoldOut ? "warning" : available <= 3 ? "urgent" : "safe") as
          | "urgent"
          | "safe"
          | "warning",
        occupancyPercent: occupancy,
      };

      packageQuotas[pkg.slug] = summary;

      const facilitiesIncluded = Array.isArray(pkg.facilities_included)
        ? pkg.facilities_included
        : [];
      const highlights = pickFacilityHighlights(
        facilitiesIncluded,
        String(pkg.category || "")
      );
      const scheduleDates =
        openUpcomingDates.length > 0
          ? Array.from(new Set(openUpcomingDates))
          : primaryDateRaw
            ? [primaryDateRaw]
            : [];

      packagesMap.set(pkg.slug, {
        id: pkg.id,
        slug: pkg.slug,
        title: pkg.title,
        category: pkg.category,
        categoryLabel:
          pkg.category === "private_trip" ? "Private Trip" : "Open Trip",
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
          ? Number(
              (
                reviewStatsMap[pkg.id].sum / reviewStatsMap[pkg.id].count
              ).toFixed(1)
            )
          : 5.0,
        reviewCount: reviewStatsMap[pkg.id]?.count || 0,
        agentName: pkg.travel_agents?.business_name || "Mitra Nusabook",
        agentSlug: pkg.travel_agents?.slug || "",
        isVerified: Boolean(pkg.travel_agents?.is_verified),
        scheduleId: nextOpen.id,
        departureDateRaw: primaryDateRaw,
        scheduleDates,
        facilitiesIncluded,
        nextDepartureDate: new Date(nextOpen.departure_date).toLocaleDateString(
          "id-ID",
          {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric",
          }
        ),
        pricePerPax: Number(nextOpen.price_per_pax || 0),
        vehicleType: highlights.vehicleType,
        facility: highlights.facility,
        ...summary,
      });
    }
  }

  // Smart Merge: ensure all 8 verified curated Indonesian packages appear with active future schedules
  // whenever the database has not been seeded yet or only holds stale past schedules.
  for (const cPkg of CATALOG_PACKAGES) {
    const existing = packagesMap.get(cPkg.slug);
    const hasLiveFutureSchedule =
      existing && !existing.isSoldOut && existing.departureDateRaw >= today;

    if (hasLiveFutureSchedule) {
      continue;
    }

    const openDates: string[] = [];
    for (const sch of cPkg.schedules) {
      const total = Number(sch.totalQuota || 0);
      const reserved = Number(sch.reservedQuota || 0);
      const booked = Number(sch.bookedQuota || 0);
      const available = Math.max(0, total - reserved - booked);
      const isSoldOut = available <= 0 || sch.status !== "OPEN";
      const dateStr = String(sch.departureDate || "").slice(0, 10);

      if (!isSoldOut && dateStr >= today) {
        openDates.push(dateStr);
      }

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

      scheduleDetails[sch.id] = {
        scheduleId: sch.id,
        packageSlug: cPkg.slug,
        agentSlug: cPkg.agent.slug,
        agentBusinessName: cPkg.agent.business_name,
        tripTitle: cPkg.title,
        thumbnailUrl: cPkg.thumbnail_url,
        meetingPoint: cPkg.meeting_point,
        departureDate: dateStr,
        pricePerPax: Number(sch.pricePerPax || cPkg.pricePerPax),
        totalQuota: total,
        availableSeats: available,
        isSoldOut,
      };
    }

    const primarySch =
      cPkg.schedules.find(
        (s) => s.status === "OPEN" && String(s.departureDate) >= today
      ) || cPkg.schedules[0];

    if (!primarySch) continue;

    const total = Number(primarySch.totalQuota || 0);
    const reserved = Number(primarySch.reservedQuota || 0);
    const booked = Number(primarySch.bookedQuota || 0);
    const available = Math.max(0, total - reserved - booked);
    const isSoldOut = available <= 0 || primarySch.status !== "OPEN";
    const occupancy = Math.min(
      100,
      Math.round(((total - available) / Math.max(1, total)) * 100)
    );
    const primaryDateRaw = String(primarySch.departureDate || "").slice(0, 10);
    const highlights = pickFacilityHighlights(
      cPkg.facilities_included || [],
      cPkg.category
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
      quotaStatus: (isSoldOut ? "warning" : available <= 3 ? "urgent" : "safe") as
        | "urgent"
        | "safe"
        | "warning",
      occupancyPercent: occupancy,
    };

    packageQuotas[cPkg.slug] = summary;

    packagesMap.set(cPkg.slug, {
      id: cPkg.id,
      slug: cPkg.slug,
      title: cPkg.title,
      category: cPkg.category,
      categoryLabel: cPkg.categoryLabel,
      durationDays: cPkg.duration_days,
      durationNights: cPkg.duration_nights,
      durationLabel: cPkg.durationLabel,
      destinationCity: cPkg.destination_city,
      locationDetails: cPkg.meeting_point || cPkg.destination_city,
      thumbnailUrl: cPkg.thumbnail_url,
      galleryUrls: cPkg.gallery_urls || [cPkg.thumbnail_url],
      thumbnailAlt: cPkg.title,
      rating: cPkg.rating,
      reviewCount: cPkg.reviewCount,
      agentName: cPkg.agent.business_name,
      agentSlug: cPkg.agent.slug,
      isVerified: cPkg.agent.is_verified,
      scheduleId: primarySch.id,
      departureDateRaw: primaryDateRaw,
      scheduleDates:
        openDates.length > 0
          ? Array.from(new Set(openDates))
          : primaryDateRaw
            ? [primaryDateRaw]
            : [],
      facilitiesIncluded: cPkg.facilities_included || [],
      nextDepartureDate: new Date(primarySch.departureDate).toLocaleDateString(
        "id-ID",
        {
          weekday: "short",
          day: "numeric",
          month: "short",
          year: "numeric",
        }
      ),
      originalPrice: cPkg.originalPrice,
      pricePerPax: Number(primarySch.pricePerPax || cPkg.pricePerPax),
      vehicleType: cPkg.vehicleType || highlights.vehicleType,
      facility: highlights.facility,
      ...summary,
    });
  }

  return {
    packages: packageQuotas,
    schedules: scheduleQuotas,
    scheduleDetails,
    catalog: Array.from(packagesMap.values()),
  };
}
