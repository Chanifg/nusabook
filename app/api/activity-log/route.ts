import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logUserActivity } from "@/lib/activity/logger";

const ALLOWED_CLIENT_ACTIONS = new Set(["LOGIN", "REGISTER"]);

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ success: false, skipped: true }, { status: 200 });
    }

    const body = await request.json().catch(() => ({}));
    const rawAction = String(body.action || "").toUpperCase().trim();
    if (!ALLOWED_CLIENT_ACTIONS.has(rawAction)) {
      return NextResponse.json({ success: false, skipped: true }, { status: 200 });
    }

    await logUserActivity({
      userId: user.id,
      userEmail: user.email || null,
      action: rawAction,
      description:
        String(body.description || "").trim() ||
        (rawAction === "LOGIN"
          ? "Pengguna masuk ke sistem Nusabook"
          : "Pendaftaran akun baru berhasil"),
      metadata:
        body.metadata && typeof body.metadata === "object" ? body.metadata : {},
    });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, skipped: true }, { status: 200 });
  }
}
