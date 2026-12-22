import { redirect } from "next/navigation";
import { getBackofficeContext } from "@/lib/backoffice/context";
import {
  SchedulesList,
  type ScheduleWithPackage,
  type PackageOption,
} from "@/components/dashboard/schedules-list";

export const metadata = {
  title: "Kelola Jadwal Keberangkatan - Nusabook",
  description: "Manajemen jadwal perjalanan, alokasi kuota, dan harga tiket trip.",
};

export default async function SchedulesPage() {
  const { supabase, agent } = await getBackofficeContext();

  if (!agent) {
    redirect("/dashboard/profile");
  }

  const { data: packagesData } = await supabase
    .from("tour_packages")
    .select("id, title")
    .eq("agent_id", agent.id)
    .order("title", { ascending: true });

  const packages: PackageOption[] = (packagesData || []).map((pkg) => ({
    id: pkg.id,
    title: pkg.title,
  }));

  const packageIds = packages.map((p) => p.id);
  let schedules: ScheduleWithPackage[] = [];

  if (packageIds.length > 0) {
    const { data: schedulesData } = await supabase
      .from("trip_schedules")
      .select(
        "id, package_id, departure_date, return_date, total_quota, reserved_quota, booked_quota, price_per_pax, status, version, created_at, updated_at, tour_package:tour_packages(id, title, slug, category, destination_city)"
      )
      .in("package_id", packageIds)
      .order("departure_date", { ascending: true });

    schedules = (schedulesData as unknown as ScheduleWithPackage[]) || [];
  }

  return <SchedulesList initialSchedules={schedules} packages={packages} />;
}
