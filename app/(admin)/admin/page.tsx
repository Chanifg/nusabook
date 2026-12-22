import { loadAdminDashboardData } from "@/lib/admin/auth";
import { AdminConsoleClient } from "@/components/admin/admin-console-client";

export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  const initialData = await loadAdminDashboardData();
  return <AdminConsoleClient initialData={initialData} />;
}
