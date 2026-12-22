import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminServiceClient } from "@/lib/admin/auth";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: "Sesi login tidak valid. Silakan masuk ulang." },
        { status: 401 }
      );
    }

    const { data: agent, error: agentError } = await supabase
      .from("travel_agents")
      .select("id")
      .eq("owner_id", user.id)
      .maybeSingle();

    if (agentError || !agent) {
      return NextResponse.json(
        { success: false, error: "Profil usaha mitra tidak ditemukan." },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { success: false, error: "Pilih file foto banner terlebih dahulu." },
        { status: 400 }
      );
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        {
          success: false,
          error: "Format file tidak didukung. Gunakan JPG, PNG, atau WEBP.",
        },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { success: false, error: "Ukuran foto banner maksimal 2 MB." },
        { status: 400 }
      );
    }

    const ext =
      file.type === "image/png"
        ? "png"
        : file.type === "image/webp"
          ? "webp"
          : "jpg";
    const storagePath = `${agent.id}/packages/banner-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const db = createAdminServiceClient() || supabase;
    const { error: uploadError } = await db.storage
      .from("agent-assets")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: true,
      });

    if (uploadError) {
      return NextResponse.json(
        { success: false, error: `Gagal mengunggah foto banner: ${uploadError.message}` },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = db.storage
      .from("agent-assets")
      .getPublicUrl(storagePath);
    const publicUrl = publicUrlData?.publicUrl || storagePath;

    return NextResponse.json({
      success: true,
      url: publicUrl,
      message: "Foto banner paket berhasil diunggah.",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal mengunggah foto banner.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
