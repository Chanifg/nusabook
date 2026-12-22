import { CATALOG_PACKAGES } from "@/lib/catalog-data";
import { computeGroupPricing } from "@/lib/payment/pricing";

export function isLocalDevDummyActive(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.LOCAL_DEV_DUMMY_PACKAGES === "true"
  );
}

export function getLocalDevPackageRows(): any[] {
  if (!isLocalDevDummyActive()) return [];

  return CATALOG_PACKAGES.map((pkg) => ({
    id: pkg.id,
    slug: pkg.slug,
    title: pkg.title,
    category: pkg.category,
    duration_days: pkg.duration_days,
    duration_nights: pkg.duration_nights,
    destination_city: pkg.destination_city,
    meeting_point: pkg.meeting_point,
    description: pkg.description,
    itinerary: pkg.itinerary,
    facilities_included: pkg.facilities_included,
    facilities_excluded: pkg.facilities_excluded,
    cancellation_policy: pkg.cancellation_policy,
    thumbnail_url: pkg.thumbnail_url,
    gallery_urls: pkg.gallery_urls,
    is_published: true,
    deleted_at: null,
    travel_agents: {
      id: pkg.agent.id,
      business_name: pkg.agent.business_name,
      slug: pkg.agent.slug,
      city: pkg.agent.city,
      office_address: pkg.agent.office_address,
      whatsapp_number: pkg.agent.whatsapp_number,
      description: pkg.agent.description,
      is_verified: pkg.agent.is_verified,
      is_active: true,
    },
    trip_schedules: pkg.schedules.map((s) => ({
      id: s.id,
      departure_date: s.departureDate,
      return_date: s.returnDate,
      total_quota: s.totalQuota,
      reserved_quota: s.reservedQuota,
      booked_quota: s.bookedQuota,
      price_per_pax: s.pricePerPax,
      status: s.status,
      deleted_at: null,
    })),
  }));
}

export function getLocalDevStorefront(slug: string): {
  agentData: any;
  packages: any[];
} | null {
  if (!isLocalDevDummyActive()) return null;

  const rows = getLocalDevPackageRows().filter(
    (r) => r.travel_agents.slug.toLowerCase() === slug.toLowerCase()
  );
  if (rows.length === 0) return null;

  const firstAgent = rows[0].travel_agents;
  return {
    agentData: {
      ...firstAgent,
      banner_url: rows[0].thumbnail_url || "/images/trips/borobudur-merapi.jpg",
    },
    packages: rows,
  };
}

export function getLocalDevPackageDetail(
  slug: string,
  packageSlug: string
): {
  agentData: any;
  packageData: any;
} | null {
  if (!isLocalDevDummyActive()) return null;

  const match = getLocalDevPackageRows().find(
    (r) =>
      r.travel_agents.slug.toLowerCase() === slug.toLowerCase() &&
      r.slug.toLowerCase() === packageSlug.toLowerCase()
  );
  if (!match) return null;

  return {
    agentData: match.travel_agents,
    packageData: match,
  };
}

export function resolveLocalDevSchedule(scheduleId: string, pax: number) {
  if (!isLocalDevDummyActive()) return null;

  for (const row of getLocalDevPackageRows()) {
    const sch = row.trip_schedules.find((s: any) => s.id === scheduleId);
    if (sch) {
      const calc = computeGroupPricing(Number(sch.price_per_pax), pax);
      return {
        schedule: sch,
        pkg: row,
        agent: row.travel_agents,
        pricing: {
          scheduleId: sch.id,
          agentId: row.travel_agents.id,
          tripTitle: row.title,
          departureDate: sch.departure_date,
          scheduleStatus: sch.status,
          ...calc,
          source: "database" as const,
        },
      };
    }
  }
  return null;
}

const globalForDevFixtures = globalThis as unknown as {
  __nusabookLocalDevOrders?: Map<string, any>;
};

function getLocalDevOrderMap(): Map<string, any> {
  if (!globalForDevFixtures.__nusabookLocalDevOrders) {
    globalForDevFixtures.__nusabookLocalDevOrders = new Map<string, any>();
  }
  return globalForDevFixtures.__nusabookLocalDevOrders;
}

export function saveLocalDevBookingRecord(record: any): void {
  if (!isLocalDevDummyActive()) return;
  getLocalDevOrderMap().set(String(record.booking_code).toUpperCase(), record);
}

export function getLocalDevBookingRecord(bookingCode: string): any | null {
  if (!isLocalDevDummyActive()) return null;
  const code = String(bookingCode || "").trim().toUpperCase();
  const rec = getLocalDevOrderMap().get(code) || null;
  if (
    rec &&
    rec.payment_status === "UNPAID" &&
    rec.payment_expired_at &&
    new Date(rec.payment_expired_at).getTime() <= Date.now()
  ) {
    rec.payment_status = "EXPIRED";
  }
  return rec;
}
