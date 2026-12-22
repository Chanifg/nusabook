import { NextResponse } from "next/server";
import { loadAdminDashboardData, requireSuperAdmin } from "@/lib/admin/auth";

export async function GET() {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    const data = await loadAdminDashboardData(auth.userId);
    return NextResponse.json({
      success: true,
      users: data.users,
      activityLogs: data.activityLogs,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat daftar pengguna." },
      { status: 500 }
    );
  }
}
