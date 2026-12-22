import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminServiceClient } from "@/lib/admin/auth";
import { isSuperAdminRole } from "@/lib/auth/guards";
import { AdminShell } from "@/components/admin/admin-shell";

export const metadata: Metadata = {
  title: "Super Admin Portal • Nusabook",
  description:
    "Konsol Super Admin Nusabook • Monitoring Ekosistem SaaS & Marketplace, Verifikasi Mitra, dan Escrow Ledger.",
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login?redirect=/admin");
  }

  const db = createAdminServiceClient() || supabase;
  const { data: profile } = (await db
    .from("profiles")
    .select("full_name, phone_number, role")
    .eq("id", user.id)
    .maybeSingle()) as any;

  if (!profile?.role) {
    redirect("/login?redirect=/admin");
  }

  if (profile.role === "customer") {
    redirect("/account");
  }

  if (!isSuperAdminRole(profile.role)) {
    redirect("/dashboard");
  }

  const [unverifiedRes, pendingPayoutRes, pendingPaymentRes] = await Promise.all([
    db
      .from("travel_agents")
      .select("id", { count: "exact", head: true })
      .eq("is_verified", false),
    db
      .from("agent_payouts")
      .select("id", { count: "exact", head: true })
      .eq("status", "REQUESTED"),
    db
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("payment_status", "WAITING_VERIFICATION"),
  ]);

  const adminName = profile?.full_name || "Super Admin Nusabook";
  const initials =
    adminName
      .split(" ")
      .filter(Boolean)
      .map((n: string) => n[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "SA";

  return (
    <AdminShell
      adminName={adminName}
      adminEmail={user.email || ""}
      initials={initials}
      userRole={profile?.role || "super_admin"}
      pendingKycCount={unverifiedRes.count || 0}
      pendingPayoutCount={pendingPayoutRes.count || 0}
      pendingPaymentCount={pendingPaymentRes.count || 0}
    >
      {children}
    </AdminShell>
  );
}
