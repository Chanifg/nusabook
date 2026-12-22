import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { getServerDbClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    const guard = await requireSuperAdmin();
    if (!guard.ok) return guard.response;

    const supabase = await getServerDbClient();
    const { data: logs, error } = await (supabase.from("payment_logs") as any)
      .select("id, booking_id, order_code, reference_id, event_type, provider, http_status, signature_valid, notes, created_at")
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      return NextResponse.json(
        { success: false, error: `Gagal memuat audit log pembayaran: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, logs: logs || [] });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat log webhook." },
      { status: 500 }
    );
  }
}
