import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createPublicReadClient } from "@/lib/supabase/public";
import { findCatalogAgent } from "@/lib/catalog-data";
import { getJakartaTodayDateString } from "@/lib/payment/pricing";
import { formatRupiah } from "@/lib/utils";
import { MaterialIcon } from "@/components/ui/icon";
import { TripImage } from "@/components/ui/trip-image";
import { RetrieveBookingTrigger } from "@/components/marketplace/retrieve-booking-trigger";

export const revalidate = 30;

const getStorefrontBundle = cache(async (slug: string) => {
  const supabase = createPublicReadClient();
  const [agentRes, primaryPkgRes] = await Promise.all([
    supabase
      .from("travel_agents")
      .select("*")
      .eq("slug", slug)
      .eq("is_active", true)
      .maybeSingle(),
    (supabase.from("tour_packages") as any)
      .select("*, trip_schedules(*), travel_agents!inner(slug, is_active)")
      .eq("travel_agents.slug", slug)
      .eq("travel_agents.is_active", true)
      .eq("is_published", true)
      .is("deleted_at", null),
  ]);

  let pkgRows = primaryPkgRes.data as any[];
  if (
    primaryPkgRes.error &&
    /deleted_at|does not exist/i.test(primaryPkgRes.error.message || "")
  ) {
    const legacyPkgRes = await (supabase.from("tour_packages") as any)
      .select("*, trip_schedules(*), travel_agents!inner(slug, is_active)")
      .eq("travel_agents.slug", slug)
      .eq("travel_agents.is_active", true)
      .eq("is_published", true);
    pkgRows = (legacyPkgRes.data as any[]) || [];
  }

  let agentData = agentRes.data as any;
  const packagesMap = new Map<string, any>();
  for (const pkg of pkgRows || []) {
    packagesMap.set(pkg.slug, {
      ...pkg,
      trip_schedules: (pkg.trip_schedules || []).filter((sch: any) => !sch.deleted_at),
    });
  }

  const catalogAgent = findCatalogAgent(slug);
  if (catalogAgent && catalogAgent.slug.toLowerCase() === slug.toLowerCase()) {
    if (!agentData) {
      agentData = {
        id: catalogAgent.id,
        business_name: catalogAgent.business_name,
        slug: catalogAgent.slug,
        city: catalogAgent.city,
        office_address: catalogAgent.office_address,
        whatsapp_number: catalogAgent.whatsapp_number,
        description: catalogAgent.description,
        is_verified: catalogAgent.is_verified,
        is_active: true,
        banner_url: catalogAgent.packages[0]?.thumbnail_url || "/images/trips/borobudur-merapi.jpg",
      };
    }

    const today = getJakartaTodayDateString();
    for (const cPkg of catalogAgent.packages) {
      const existing = packagesMap.get(cPkg.slug);
      const hasFutureDbSchedule =
        existing &&
        Array.isArray(existing.trip_schedules) &&
        existing.trip_schedules.some(
          (s: any) => String(s.departure_date || "").slice(0, 10) >= today && s.status === "OPEN"
        );

      if (!hasFutureDbSchedule) {
        packagesMap.set(cPkg.slug, {
          id: cPkg.id,
          title: cPkg.title,
          slug: cPkg.slug,
          category: cPkg.category,
          duration_days: cPkg.duration_days,
          duration_nights: cPkg.duration_nights,
          destination_city: cPkg.destination_city,
          meeting_point: cPkg.meeting_point,
          description: cPkg.description,
          thumbnail_url: cPkg.thumbnail_url,
          gallery_urls: cPkg.gallery_urls,
          trip_schedules: cPkg.schedules.map((s) => ({
            id: s.id,
            departure_date: s.departureDate,
            return_date: s.returnDate,
            total_quota: s.totalQuota,
            reserved_quota: s.reservedQuota,
            booked_quota: s.bookedQuota,
            price_per_pax: s.pricePerPax,
            status: s.status,
          })),
        });
      }
    }
  }

  return { agentData, packages: Array.from(packagesMap.values()) };
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  let title = "Etalase Mitra Travel";
  let description = "Jelajahi paket Open Trip & Private Trip resmi dengan kuota real-time di Nusabook.";

  try {
    const { agentData: agent } = await getStorefrontBundle(slug);
    if (agent) {
      title = `${agent.business_name} (${agent.city})`;
      description = agent.description || description;
    }
  } catch {
    // Fallback metadata only
  }

  return {
    title,
    description,
    openGraph: { title, description, type: "website" },
  };
}

export default async function StorefrontPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = createPublicReadClient();
  const { agentData, packages } = await getStorefrontBundle(slug);

  if (!agentData) {
    notFound();
  }

  let totalPaidTrips = 0;
  let totalServedPax = 0;
  let avgRatingText = "5.0";
  let reviewCount = 0;

  try {
    const packageIds = packages.map((p) => p.id);
    const [paidRes, revRes] = await Promise.all([
      (supabase.from("bookings") as any)
        .select("total_pax")
        .eq("agent_id", agentData.id)
        .eq("payment_status", "PAID"),
      packageIds.length > 0
        ? (supabase.from("trip_reviews") as any)
            .select("rating")
            .in("package_id", packageIds)
            .eq("is_verified", true)
        : Promise.resolve({ data: [] }),
    ]);
    const paidRows = (paidRes.data as any[]) || [];
    totalPaidTrips = paidRows.length;
    totalServedPax = paidRows.reduce((acc, row) => acc + Number(row.total_pax || 0), 0);

    const revRows = (revRes.data as any[]) || [];
    reviewCount = revRows.length;
    if (reviewCount > 0) {
      const sum = revRows.reduce((acc, r) => acc + Number(r.rating || 5), 0);
      avgRatingText = (sum / reviewCount).toFixed(1);
    }
  } catch {
    // Keep clean zero defaults if aggregate query fails
  }

  const businessName = agentData.business_name;
  const city = agentData.city || "";
  const description = agentData.description || "";
  const whatsapp = agentData.whatsapp_number || "";
  const bannerUrl =
    agentData.banner_url ||
    packages[0]?.thumbnail_url ||
    "/images/trips/borobudur-merapi.jpg";

  return (
    <div className="bg-surface font-body-regular text-on-surface antialiased min-h-screen">
      {/* Top Header */}
      <header className="fixed top-0 w-full z-50 bg-surface/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
        <div className="h-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 flex items-center justify-between">
          {/* LEFT: Logo + Live badge + explore pill */}
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-space-xs">
              <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center font-bold text-lg">
                N
              </div>
              <span className="font-headline-sm text-headline-sm text-primary font-bold">
                Nusabook
              </span>
            </Link>
            
            <Link
              href="/explore"
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container text-on-surface-variant hover:bg-primary hover:text-on-primary text-xs font-semibold transition-all"
            >
              <MaterialIcon name="explore" className="text-[14px]" />
              Jelajah Wisata
            </Link>
          </div>

          {/* RIGHT: Guest Actions + WhatsApp CTA */}
          <div className="flex items-center gap-2">
            <RetrieveBookingTrigger />
            <Link
              href="/login"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-primary/25 text-primary hover:bg-primary/5 font-body-semibold text-xs transition-colors font-bold"
            >
              Masuk
            </Link>
            <a
              href={`https://wa.me/${whatsapp.replace(/\D/g, "")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-secondary-container hover:bg-secondary text-on-primary font-body-semibold text-xs transition-all shadow-sm"
            >
              <MaterialIcon name="chat" className="text-base" />
              <span className="hidden sm:inline">Hubungi Mitra</span>
            </a>
          </div>
        </div>
      </header>

      <main className="w-full pt-16 bg-surface min-h-[calc(100vh-14rem)]">
        {/* Top Breadcrumb Bar */}
        <div className="w-full bg-surface-container-low py-space-sm px-4 sm:px-6 lg:px-12">
          <div className="max-w-7xl mx-auto flex items-center gap-space-xs text-on-surface-variant font-caption text-caption flex-wrap">
            <Link href="/" className="hover:text-primary transition-colors flex items-center gap-1">
              <MaterialIcon name="home" className="text-sm" /> Beranda
            </Link>
            <span className="text-outline-variant">/</span>
            <Link href="/explore" className="hover:text-primary transition-colors">
              Mitra Terverifikasi
            </Link>
            <span className="text-outline-variant">/</span>
            <span className="text-on-surface-variant">{city}</span>
            <span className="text-outline-variant">/</span>
            <span className="font-body-semibold text-primary font-bold">{businessName}</span>
          </div>
        </div>

        {/* Agency Hero Section */}
        <section className="relative w-full">
          {/* Cover Banner */}
          <div
            className="w-full h-72 sm:h-80 lg:h-96 relative bg-cover bg-center overflow-hidden"
            style={{
              backgroundImage: `url("${bannerUrl}")`,
            }}
          >
            <div className="absolute inset-0 bg-gradient-to-t from-background via-primary/30 to-black/50" />
            <div className="relative max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-12 flex justify-end items-start pt-6">
              <div className="hidden sm:flex items-center gap-2 bg-black/60 backdrop-blur-md text-white px-3 py-1.5 rounded-lg font-caption text-caption">
                <MaterialIcon name="photo_camera" className="text-sm text-secondary-fixed" />
                <span>Basecamp: {city}</span>
              </div>
            </div>
          </div>

          {/* Floating Profile Card */}
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 -mt-20 sm:-mt-24 relative z-10">
            <div className="bg-surface-container-lowest rounded-xl p-6 lg:p-8 shadow-xl flex flex-col lg:flex-row gap-6 lg:items-start justify-between border border-outline-variant/20">
              <div className="flex flex-col sm:flex-row gap-6 items-start">
                <div className="relative w-20 h-20 sm:w-24 sm:h-24 lg:w-28 lg:h-28 rounded-xl bg-primary text-on-primary flex items-center justify-center font-bold text-3xl shrink-0 shadow-md">
                  {businessName.slice(0, 2).toUpperCase()}
                  <div
                    className="absolute -bottom-2 -right-2 bg-emerald-500 text-white w-7 h-7 rounded-full flex items-center justify-center shadow"
                    title="Terverifikasi Resmi"
                  >
                    <MaterialIcon name="verified" className="text-base" />
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h1 className="font-headline-md text-headline-md text-primary font-bold tracking-tight">
                      {businessName}
                    </h1>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-micro-badge text-micro-badge font-bold">
                      <MaterialIcon name="shield_person" className="text-xs" /> Mitra Pilihan
                    </span>
                  </div>

                  {/* Credentials */}
                  <div className="flex items-center gap-2 flex-wrap text-outline font-caption text-caption">
                    <span className="bg-surface-container px-2.5 py-1 rounded font-body-semibold text-on-surface">
                      NIB Terdaftar
                    </span>
                    <span className="bg-surface-container px-2.5 py-1 rounded">
                      Izin Resmi Operasional
                    </span>
                    <span className="bg-surface-container px-2.5 py-1 rounded">
                      Pemandu Bersertifikat
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-on-surface-variant font-caption text-caption pt-1">
                    <MaterialIcon name="location_on" className="text-base text-secondary" />
                    <span>{city}</span>
                    <span className="text-outline-variant">•</span>
                    <span className="text-emerald-700 font-body-semibold flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" /> Jam Buka: 24/7 Support
                    </span>
                  </div>
                </div>
              </div>

              {/* Actions & Escrow badge */}
              <div className="flex flex-col sm:flex-row lg:flex-col items-stretch lg:items-end gap-3 shrink-0">
                <a
                  href={`https://wa.me/${whatsapp.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-secondary-container text-on-primary font-body-semibold text-sm hover:opacity-95 shadow-sm transition-all"
                >
                  <MaterialIcon name="chat" className="text-lg" />
                  <span>WhatsApp Resmi Operator</span>
                </a>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-primary-fixed text-on-primary-fixed font-caption text-caption self-start lg:self-end">
                  <MaterialIcon name="lock" className="text-sm text-primary" />
                  <span>Pembayaran Escrow Terproteksi Nusabook</span>
                </div>
              </div>
            </div>

            {/* Quick Metrics Strip */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
              <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex items-center gap-3 border border-outline-variant/20">
                <div className="w-10 h-10 rounded-lg bg-secondary-fixed flex items-center justify-center text-secondary">
                  <MaterialIcon name="star" className="text-xl" />
                </div>
                <div>
                  <div className="font-headline-sm text-headline-sm text-on-surface font-bold">
                    {avgRatingText}<span className="text-caption font-caption text-outline"> / 5.0</span>
                  </div>
                  <div className="font-caption text-caption text-outline">
                    {reviewCount > 0 ? `${reviewCount} Ulasan Terverifikasi` : "Mitra Terverifikasi"}
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex items-center gap-3 border border-outline-variant/20">
                <div className="w-10 h-10 rounded-lg bg-primary-fixed flex items-center justify-center text-primary">
                  <MaterialIcon name="flight_takeoff" className="text-xl" />
                </div>
                <div>
                  <div className="font-headline-sm text-headline-sm text-on-surface font-bold">
                    {packages.length} Paket
                  </div>
                  <div className="font-caption text-caption text-outline">Katalog Trip Aktif</div>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex items-center gap-3 border border-outline-variant/20">
                <div className="w-10 h-10 rounded-lg bg-tertiary-fixed flex items-center justify-center text-tertiary">
                  <MaterialIcon name="groups" className="text-xl" />
                </div>
                <div>
                  <div className="font-headline-sm text-headline-sm text-on-surface font-bold">
                    {totalServedPax > 0 ? `${totalServedPax} Pax` : `${totalPaidTrips} Order`}
                  </div>
                  <div className="font-caption text-caption text-outline">Peserta Terkonfirmasi</div>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex items-center gap-3 border border-outline-variant/20">
                <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-700">
                  <MaterialIcon name="verified_user" className="text-xl" />
                </div>
                <div>
                  <div className="font-headline-sm text-headline-sm text-emerald-700 font-bold">
                    {agentData.is_verified ? "Resmi" : "Aktif"}
                  </div>
                  <div className="font-caption text-caption text-outline">Proteksi Dana Escrow</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section: Katalog Paket Wisata */}
        <section id="katalog-trip" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 py-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
            <div>
              <span className="font-micro-badge text-micro-badge uppercase tracking-wider text-primary font-bold">
                Jadwal &amp; Etalase Resmi
              </span>
              <h2 className="font-headline-md text-headline-md text-on-surface font-bold mt-1">
                Paket Wisata &amp; Open Trip Terbuka
              </h2>
              <p className="text-on-surface-variant text-sm mt-1">
                Pilih paket perjalanan dan amankan kuota kursi dengan proteksi Pessimistic Seat Hold.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {packages.length > 0 ? (
              packages.map((pkg: any) => {
                const isPrivate = pkg.category === "private_trip";
                const schedule = pkg.trip_schedules?.[0];
                const price = schedule?.price_per_pax || 375000;
                const quotaRemaining = schedule
                  ? Math.max(0, schedule.total_quota - schedule.reserved_quota - schedule.booked_quota)
                  : 6;

                return (
                  <div
                    key={pkg.id}
                    className="bg-surface-container-lowest rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col border border-outline-variant/20 group"
                  >
                    <div className="relative h-48 w-full bg-surface-container overflow-hidden">
                      <TripImage
                        src={pkg.thumbnail_url || "/images/trips/borobudur-merapi.jpg"}
                        fallbackSrc="/images/trips/borobudur-merapi.jpg"
                        alt={pkg.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute top-3 left-3">
                        <span className="px-2.5 py-1 rounded-full bg-primary text-on-primary font-micro-badge text-micro-badge font-bold uppercase shadow-sm">
                          {isPrivate ? "PRIVATE CHARTER" : "OPEN TRIP"}
                        </span>
                      </div>
                      <div className="absolute bottom-3 right-3 bg-black/60 backdrop-blur-md text-white px-2 py-0.5 rounded font-mono text-[11px]">
                        {pkg.duration_days} Hari
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-1 text-xs text-on-surface-variant">
                          <MaterialIcon name="pin_drop" className="text-sm text-primary" />
                          <span>{pkg.destination_city}</span>
                        </div>
                        <h3 className="font-title-md text-title-md font-bold text-on-surface group-hover:text-primary transition-colors line-clamp-2">
                          {pkg.title}
                        </h3>
                        <p className="text-xs text-on-surface-variant line-clamp-2">
                          {pkg.description || "Perjalanan seru dengan fasilitas lengkap dan pemandu profesional."}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-surface-container flex items-center justify-between">
                        <div className="flex flex-col">
                          <span className="text-[11px] text-on-surface-variant">Mulai Dari</span>
                          <span className="font-headline-sm text-headline-sm font-bold text-primary">
                            {formatRupiah(price)}
                          </span>
                        </div>
                        <Link
                          href={`/${slug}/packages/${pkg.slug}`}
                          prefetch={false}
                          className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-body-semibold text-xs transition-colors shadow-sm"
                        >
                          Pesan Tiket
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 col-span-full p-10 text-center flex flex-col items-center justify-center max-w-lg mx-auto my-4 shadow-sm">
                <div className="w-16 h-16 rounded-2xl bg-surface-container flex items-center justify-center text-outline mb-4">
                  <MaterialIcon name="travel_explore" className="text-3xl" />
                </div>
                <h4 className="font-title-md text-title-md font-bold text-on-surface mb-2">
                  Belum Ada Jadwal Aktif
                </h4>
                <p className="font-body-regular text-body-regular text-on-surface-variant mb-6 text-sm">
                  {businessName} sedang menyiapkan kuota keberangkatan terbaru. Anda dapat langsung menanyakan jadwal khusus melalui pesan resmi atau mengeksplorasi destinasi mitra lainnya.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <a
                    href={`https://wa.me/${whatsapp.replace(/[^0-9]/g, "")}?text=Halo%20${encodeURIComponent(businessName)},%20saya%20ingin%20tanya%20jadwal%20trip%20terbaru`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#10b981] hover:bg-[#059669] text-white font-body-semibold text-xs shadow-sm transition-all font-bold"
                  >
                    <MaterialIcon name="chat" className="text-[18px]" />
                    <span>Tanya via WhatsApp</span>
                  </a>
                  <Link
                    href="/explore"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-body-semibold text-xs transition-colors"
                  >
                    <MaterialIcon name="explore" className="text-[18px]" />
                    <span>Jelajahi Paket Lain</span>
                  </Link>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Escrow Guarantee Callout */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 pb-16">
          <div className="bg-surface-container-low rounded-2xl p-6 lg:p-8 flex flex-col md:flex-row items-center justify-between gap-6 border border-outline-variant/20">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
                <MaterialIcon name="verified_user" className="text-2xl" />
              </div>
              <div className="flex flex-col">
                <h3 className="font-title-md text-title-md font-bold text-on-surface">
                  Dana Wisatawan Terlindungi Rekening Bersama (Escrow Vault)
                </h3>
                <p className="font-caption text-caption text-on-surface-variant mt-0.5 max-w-2xl">
                  Pembayaran Anda diamankan di sistem NusaBook dan hanya diteruskan ke mitra setelah
                  keberangkatan trip terverifikasi sukses. Bebas risiko penipuan dan overbooking.
                </p>
              </div>
            </div>
            <Link
              href="/explore"
              className="px-5 py-2.5 rounded-lg bg-primary text-on-primary font-body-semibold text-xs transition-colors shrink-0 shadow-sm"
            >
              Jelajahi Paket Lainnya
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
