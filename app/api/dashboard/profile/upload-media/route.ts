import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminServiceClient } from "@/lib/admin/auth";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_KINDS = new Set(["logo", "banner"]);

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
    const kind = String(formData.get("kind") || "").trim().toLowerCase();
    const file = formData.get("file");

    if (!ALLOWED_KINDS.has(kind)) {
      return NextResponse.json(
        { success: false, error: "Jenis media harus 'logo' atau 'banner'." },
        { status: 400 }
      );
    }

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { success: false, error: "Pilih file gambar terlebih dahulu." },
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
        { success: false, error: "Ukuran gambar maksimal 2 MB." },
        { status: 400 }
      );
    }

    const ext =
      file.type === "image/png"
        ? "png"
        : file.type === "image/webp"
          ? "webp"
          : "jpg";
    const storagePath = `${agent.id}/${kind}-${Date.now()}.${ext}`;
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
        { success: false, error: `Gagal mengunggah gambar: ${uploadError.message}` },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = db.storage
      .from("agent-assets")
      .getPublicUrl(storagePath);
    const publicUrl = publicUrlData?.publicUrl || storagePath;

    const column = kind === "logo" ? "logo_url" : "banner_url";
    const { error: updateError } = await (db.from("travel_agents") as any)
      .update({
        [column]: publicUrl,
        updated_at: new Date().toISOString(),
      })
      .eq("id", agent.id);

    if (updateError) {
      return NextResponse.json(
        { success: false, error: `Gambar terunggah, tetapi gagal menyimpan URL: ${updateError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      kind,
      url: publicUrl,
      message: kind === "logo" ? "Logo usaha berhasil diperbarui." : "Banner storefront berhasil diperbarui.",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal mengunggah media profil.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
