import { loadAdminDashboardData, requireSuperAdmin } from "@/lib/admin/auth";
import { AdminConsoleClient } from "@/components/admin/admin-console-client";

export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  const auth = await requireSuperAdmin();
  const initialData = await loadAdminDashboardData(auth.ok ? auth.userId : undefined);
  return <AdminConsoleClient initialData={initialData} />;
}
