import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminServiceClient, requireSuperAdmin } from "@/lib/admin/auth";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { success: false, error: "File gambar QRIS wajib dipilih." },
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
        { success: false, error: "Ukuran gambar QRIS maksimal 5 MB." },
        { status: 400 }
      );
    }

    const ext =
      file.type === "image/png"
        ? "png"
        : file.type === "image/webp"
          ? "webp"
          : "jpg";
    const storagePath = `qris/platform-qris-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const db = createAdminServiceClient() || (await createClient());
    const { error: uploadErr } = await db.storage
      .from("platform-assets")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: true,
      });

    if (uploadErr) {
      return NextResponse.json(
        { success: false, error: `Gagal mengunggah gambar QRIS: ${uploadErr.message}` },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = db.storage
      .from("platform-assets")
      .getPublicUrl(storagePath);
    const qrisImageUrl = publicUrlData?.publicUrl || storagePath;

    await (db.from("platform_settings") as any)
      .upsert(
        {
          id: "default",
          qris_image_url: qrisImageUrl,
          updated_by: auth.userId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

    return NextResponse.json({
      success: true,
      message: "Gambar QRIS platform berhasil diperbarui.",
      qrisImageUrl,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal mengunggah gambar QRIS." },
      { status: 500 }
    );
  }
}
