import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminShell } from "@/components/admin/admin-shell";

export const metadata: Metadata = {
  title: "Super Admin Portal - Nusabook",
  description:
    "Konsol Super Admin Nusabook untuk monitoring ekosistem agen, verifikasi mitra, transaksi QRIS, dan pencairan Escrow.",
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

  const { data: profile } = (await supabase
    .from("profiles")
    .select("full_name, phone_number, role")
    .eq("id", user.id)
    .maybeSingle()) as { data: { full_name?: string; phone_number?: string; role?: string } | null };

  if (profile?.role !== "superadmin") {
    redirect("/dashboard");
  }

  const adminName = profile?.full_name || "Super Admin";
  const initials =
    adminName
      .split(" ")
      .filter(Boolean)
      .map((n: string) => n[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "SA";

  return (
    <AdminShell adminName={adminName} initials={initials}>
      {children}
    </AdminShell>
  );
}
