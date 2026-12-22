import { getBackofficeContext } from "@/lib/backoffice/context";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Dashboard Mitra - Nusabook",
  description:
    "Panel kendali operasional, manajemen paket wisata, dan pembukuan agen tour & travel.",
};

export default async function BackofficeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, profile, agent } = await getBackofficeContext();

  const businessName = agent?.business_name || "Mitra Tour & Travel";
  const agentSlug = agent?.slug;
  const userName =
    profile?.full_name || user.email?.split("@")[0] || "Pemilik Agen";
  const userEmail = user.email;
  const isVerified = agent?.is_verified ?? false;

  return (
    <DashboardShell
      businessName={businessName}
      agentSlug={agentSlug}
      userName={userName}
      userEmail={userEmail}
      isVerified={isVerified}
    >
      {children}
    </DashboardShell>
  );
}
