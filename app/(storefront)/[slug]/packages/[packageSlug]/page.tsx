import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  createPublicReadClient,
  shouldAttemptSoftDeleteFilter,
  rememberSoftDeleteUnsupported,
} from "@/lib/supabase/public";
import { findCatalogPackage } from "@/lib/catalog-data";
import { getJakartaTodayDateString } from "@/lib/payment/pricing";
import {
  PackageDetailView,
  ScheduleOption,
} from "./package-detail-view";

export const revalidate = 30;

const getPackageDetailBundle = cache(async (slug: string, packageSlug: string) => {
  const supabase = createPublicReadClient();
  const useSoftDelete = shouldAttemptSoftDeleteFilter();
  const basePackageQuery = (supabase.from("tour_packages") as any)
    .select("*, trip_schedules(*), travel_agents!inner(business_name, slug, is_active)")
    .eq("slug", packageSlug)
    .eq("travel_agents.slug", slug)
    .eq("travel_agents.is_active", true)
    .eq("is_published", true);

  const [agentRes, primaryPackageRes] = await Promise.all([
    supabase
      .from("travel_agents")
      .select("id, business_name, slug, city, whatsapp_number")
      .eq("slug", slug)
      .eq("is_active", true)
      .maybeSingle(),
    (useSoftDelete ? basePackageQuery.is("deleted_at", null) : basePackageQuery).maybeSingle(),
  ]);

  let rawPkg = primaryPackageRes.data;
  if (
    useSoftDelete &&
    primaryPackageRes.error &&
    /deleted_at|does not exist/i.test(primaryPackageRes.error.message || "")
  ) {
    rememberSoftDeleteUnsupported();
    const legacyPackageRes = await (supabase.from("tour_packages") as any)
      .select("*, trip_schedules(*), travel_agents!inner(business_name, slug, is_active)")
      .eq("slug", packageSlug)
      .eq("travel_agents.slug", slug)
      .eq("travel_agents.is_active", true)
      .eq("is_published", true)
      .maybeSingle();
    rawPkg = legacyPackageRes.data;
  }

  let agentData = agentRes.data;
  let packageData = rawPkg
    ? {
        ...rawPkg,
        trip_schedules: (rawPkg.trip_schedules || []).filter(
          (s: any) => !s.deleted_at
        ),
      }
    : null;

  const catalogMatch = findCatalogPackage(slug, packageSlug);
  const exactCatalogPkg =
    catalogMatch &&
    catalogMatch.agent.slug.toLowerCase() === slug.toLowerCase() &&
    catalogMatch.slug.toLowerCase() === packageSlug.toLowerCase()
      ? catalogMatch
      : undefined;

  if (exactCatalogPkg) {
    const today = getJakartaTodayDateString();
    const hasFutureOpenDbSchedule =
      packageData &&
      Array.isArray(packageData.trip_schedules) &&
      packageData.trip_schedules.some(
        (s: any) =>
          String(s.departure_date || "").slice(0, 10) >= today && s.status === "OPEN"
      );

    if (!agentData) {
      agentData = {
        id: exactCatalogPkg.agent.id,
        business_name: exactCatalogPkg.agent.business_name,
        slug: exactCatalogPkg.agent.slug,
        city: exactCatalogPkg.agent.city,
        whatsapp_number: exactCatalogPkg.agent.whatsapp_number,
      };
    }

    if (!packageData || !hasFutureOpenDbSchedule) {
      packageData = {
        id: packageData?.id || exactCatalogPkg.id,
        title: exactCatalogPkg.title,
        slug: exactCatalogPkg.slug,
        category: exactCatalogPkg.category,
        destination_city: exactCatalogPkg.destination_city,
        duration_days: exactCatalogPkg.duration_days,
        duration_nights: exactCatalogPkg.duration_nights,
        description: exactCatalogPkg.description,
        meeting_point: exactCatalogPkg.meeting_point,
        facilities_included: exactCatalogPkg.facilities_included,
        facilities_excluded: exactCatalogPkg.facilities_excluded,
        itinerary: exactCatalogPkg.itinerary,
        thumbnail_url: exactCatalogPkg.thumbnail_url,
        gallery_urls: exactCatalogPkg.gallery_urls,
        travel_agents: {
          business_name: exactCatalogPkg.agent.business_name,
          slug: exactCatalogPkg.agent.slug,
        },
        trip_schedules: exactCatalogPkg.schedules.map((s) => ({
          id: s.id,
          departure_date: s.departureDate,
          return_date: s.returnDate,
          total_quota: s.totalQuota,
          reserved_quota: s.reservedQuota,
          booked_quota: s.bookedQuota,
          price_per_pax: s.pricePerPax,
          status: s.status,
        })),
      };
    }
  }

  let reviews: any[] = [];
  let faqs: any[] = [];
  if (packageData?.id && shouldAttemptSoftDeleteFilter()) {
    const [revRes, faqRes] = await Promise.all([
      (supabase.from("trip_reviews") as any)
        .select("id, reviewer_name, reviewer_city, rating, comment, travel_date, is_verified")
        .eq("package_id", packageData.id)
        .eq("is_verified", true)
        .order("created_at", { ascending: false }),
      (supabase.from("trip_faqs") as any)
        .select("id, question, answer, sort_order")
        .or(`package_id.eq.${packageData.id},package_id.is.null`)
        .eq("is_active", true)
        .order("sort_order", { ascending: true }),
    ]);
    reviews = revRes.data || [];
    faqs = faqRes.data || [];
  }

  return { agentData, packageData, reviews, faqs };
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; packageSlug: string }>;
}): Promise<Metadata> {
  const { slug, packageSlug } = await params;
  let title = "Detail Paket Wisata";
  let description = "Pesan paket wisata dengan jadwal terverifikasi dan pembayaran QRIS aman di Nusabook.";
  let imageUrl: string | undefined;

  try {
    const { packageData: pkg } = await getPackageDetailBundle(slug, packageSlug);
    if (pkg) {
      title = `${pkg.title} - ${pkg.travel_agents?.business_name || pkg.destination_city}`;
      description = pkg.description || description;
      imageUrl = pkg.thumbnail_url || undefined;
    }
  } catch {
    // Fallback metadata only
  }

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: imageUrl ? [{ url: imageUrl }] : undefined,
    },
  };
}

export default async function PackageDetailPage({
  params,
}: {
  params: Promise<{ slug: string; packageSlug: string }>;
}) {
  const { slug, packageSlug } = await params;
  let agentData: any = null;
  let packageData: any = null;
  let reviews: any[] = [];
  let faqs: any[] = [];

  try {
    const bundle = await getPackageDetailBundle(slug, packageSlug);
    agentData = bundle.agentData;
    packageData = bundle.packageData;
    reviews = bundle.reviews;
    faqs = bundle.faqs;
  } catch {
    agentData = null;
    packageData = null;
  }

  if (!agentData || !packageData) {
    notFound();
  }

  // Map dynamic trip schedules
  const rawSchedules = packageData.trip_schedules || [];
  const schedules: ScheduleOption[] = rawSchedules.map((sch: any) => {
    const availableSeats = Math.max(
      0,
      Number(sch.total_quota || 0) -
        Number(sch.reserved_quota || 0) -
        Number(sch.booked_quota || 0)
    );
    const isSoldOut =
      availableSeats === 0 ||
      sch.status === "SOLD_OUT" ||
      sch.status === "CLOSED";

    const dateObj = new Date(sch.departure_date);
    const dateText = !isNaN(dateObj.getTime())
      ? dateObj.toLocaleDateString("id-ID", {
          weekday: "long",
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : sch.departure_date;

    return {
      id: sch.id,
      dateText,
      departureTime: "Pagi / Sesuai Jadwal",
      availableSeats,
      status: isSoldOut ? "sold_out" : availableSeats <= 3 ? "urgent" : "available",
      statusBadge: isSoldOut
        ? "Penuh (Sold Out)"
        : availableSeats <= 3
        ? `Sisa ${availableSeats} Kursi!`
        : `Tersedia ${availableSeats} Kursi`,
      isSoldOut,
      pricePerPax: sch.price_per_pax || 250000,
    };
  });

  return (
    <PackageDetailView
      slug={slug}
      packageSlug={packageSlug}
      agent={agentData}
      pkg={packageData}
      schedules={schedules}
      reviews={reviews}
      faqs={faqs}
    />
  );
}
