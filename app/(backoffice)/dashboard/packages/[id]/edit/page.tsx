import { redirect } from "next/navigation";
import { getBackofficeContext } from "@/lib/backoffice/context";
import { PackageForm } from "@/components/dashboard/package-form";
import type { TourPackage } from "@/types/database.types";

export const metadata = {
  title: "Edit Paket Wisata - Nusabook",
  description: "Formulir pembaruan paket wisata agen tour & travel.",
};

export default async function EditPackagePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, agent } = await getBackofficeContext();

  if (!agent) {
    redirect("/dashboard/profile");
  }

  const { data: packageData, error } = await supabase
    .from("tour_packages")
    .select("*")
    .eq("id", id)
    .eq("agent_id", agent.id)
    .maybeSingle();

  if (error || !packageData) {
    redirect("/dashboard/packages");
  }

  return (
    <PackageForm
      agentId={agent.id}
      initialData={packageData as TourPackage}
      isEditing={true}
    />
  );
}
