import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminServiceClient } from "@/lib/admin/auth";
import { bookingStore } from "@/lib/booking-store";
import { getNotificationProvider } from "@/lib/notifications";
import { getPlatformSettings } from "@/lib/platform/settings";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(
  request: Request,
  { params }: { params: Promise<{ bookingCode: string }> }
) {
  try {
    const { bookingCode } = await params;
    const formData = await request.formData();
    const file = formData.get("file");
    const paymentMethodRaw = String(formData.get("paymentMethod") || "QRIS_MANUAL");
    const paymentMethod =
      paymentMethodRaw === "BANK_TRANSFER" ? "BANK_TRANSFER" : "QRIS_MANUAL";

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { success: false, error: "File bukti transfer wajib diunggah." },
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
        {
          success: false,
          error: "Ukuran file terlalu besar. Maksimal 5 MB.",
        },
        { status: 400 }
      );
    }

    const db = createAdminServiceClient() || (await createClient());
    const nowIso = new Date().toISOString();

    const { data: existingBooking } = (await (db.from("bookings") as any)
      .select(
        "id, booking_code, payment_status, total_amount, payable_amount, customer_name, customer_whatsapp"
      )
      .eq("booking_code", bookingCode)
      .maybeSingle()) as any;

    const memBooking = bookingStore.getBookingByCode(bookingCode);

    if (!existingBooking && !memBooking) {
      return NextResponse.json(
        { success: false, error: "Kode pesanan tidak ditemukan." },
        { status: 404 }
      );
    }

    const currentStatus =
      existingBooking?.payment_status || memBooking?.payment_status;
    if (
      currentStatus === "PAID" ||
      currentStatus === "CANCELLED" ||
      currentStatus === "EXPIRED"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: `Pesanan sudah berstatus ${currentStatus} dan tidak menerima bukti transfer baru.`,
        },
        { status: 409 }
      );
    }

    // Upload image to Supabase Storage bucket `payment-proofs`
    const ext =
      file.type === "image/png"
        ? "png"
        : file.type === "image/webp"
          ? "webp"
          : "jpg";
    const storagePath = `${bookingCode}/${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    let proofUrl = "";
    const { error: uploadError } = await db.storage
      .from("payment-proofs")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: true,
      });

    if (uploadError) {
      return NextResponse.json(
        {
          success: false,
          error: `Gagal mengunggah bukti transfer: ${uploadError.message}`,
        },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = db.storage
      .from("payment-proofs")
      .getPublicUrl(storagePath);
    proofUrl = publicUrlData?.publicUrl || storagePath;

    if (existingBooking) {
      const { error: updateErr } = await (db.from("bookings") as any)
        .update({
          payment_status: "WAITING_VERIFICATION",
          payment_method: paymentMethod,
          payment_proof_url: proofUrl,
          payment_proof_uploaded_at: nowIso,
          payment_rejection_reason: null,
          updated_at: nowIso,
        })
        .eq("id", existingBooking.id);

      if (updateErr) {
        return NextResponse.json(
          { success: false, error: updateErr.message },
          { status: 400 }
        );
      }
    }

    if (memBooking) {
      bookingStore.updateBookingStatus(
        bookingCode,
        "WAITING_VERIFICATION" as any
      );
    }

    // Notify Super Admin (non-blocking)
    try {
      const settings = await getPlatformSettings();
      const adminPhone =
        settings.adminAlertWhatsapp || process.env.SUPERADMIN_ALERT_WHATSAPP;
      const adminEmail =
        settings.adminAlertEmail || process.env.SUPERADMIN_ALERT_EMAIL;
      if (adminPhone || adminEmail) {
        const notif = getNotificationProvider();
        await notif.sendBookingCreated({
          recipientPhone: adminPhone || "",
          recipientEmail: adminEmail || "",
          customerName: existingBooking?.customer_name || memBooking?.customer_name || "Wisatawan",
          bookingCode,
          tripTitle: `Verifikasi Bukti Transfer (${paymentMethod})`,
          pax: 1,
          totalAmount: Number(
            existingBooking?.payable_amount ||
              existingBooking?.total_amount ||
              memBooking?.total_amount ||
              0
          ),
          expiresAt: nowIso,
        });
      }
    } catch {
      // Non-blocking alert
    }

    return NextResponse.json({
      success: true,
      message:
        "Bukti transfer berhasil diunggah. Pesanan sedang diverifikasi oleh Super Admin.",
      paymentStatus: "WAITING_VERIFICATION",
      paymentProofUrl: proofUrl,
      uploadedAt: nowIso,
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: err?.message || "Terjadi kesalahan saat mengunggah bukti transfer.",
      },
      { status: 500 }
    );
  }
}
