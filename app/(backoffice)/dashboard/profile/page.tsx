import { getBackofficeContext } from "@/lib/backoffice/context";
import { ProfileForm } from "@/components/dashboard/profile-form";

export const metadata = {
  title: "Profil Usaha - Nusabook",
  description: "Pengaturan identitas bisnis dan rekening pencairan dana agen.",
};

export default async function ProfilePage() {
  const { user, profile, agent } = await getBackofficeContext();

  return (
    <ProfileForm
      profile={profile}
      agent={agent}
      userEmail={user.email}
    />
  );
}
