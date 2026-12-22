import { redirect } from "next/navigation";
import { getBackofficeContext } from "@/lib/backoffice/context";
import { PackageForm } from "@/components/dashboard/package-form";

export const metadata = {
  title: "Tambah Paket Wisata Baru - Nusabook",
  description: "Formulir pembuatan paket wisata baru untuk katalog agen.",
};

export default async function NewPackagePage() {
  const { agent } = await getBackofficeContext();

  if (!agent) {
    redirect("/dashboard/profile");
  }

  return <PackageForm agentId={agent.id} isEditing={false} />;
}
