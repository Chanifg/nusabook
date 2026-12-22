import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import {
  getServerDbClient,
  createAdminClient,
  hasServiceRoleKey,
} from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { authorizeBookingAccess } from "@/lib/security/booking-auth";
import { expireBookingIfNeeded } from "@/lib/bookings/expiration";
import { logUserActivity } from "@/lib/activity/logger";
import { getNotificationProvider } from "@/lib/notifications";
import { getPlatformSettings } from "@/lib/platform/settings";

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function detectSafeImageFormat(
  bytes: Uint8Array
): { ext: "jpg" | "png" | "webp"; mime: string } | null {
  if (bytes.length < 12) return null;

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }

  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }

  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: "webp", mime: "image/webp" };
  }

  return null;
}

function mimeFromFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

function extractProofFilename(rawUrlOrFile: string | null | undefined): string | null {
  if (!rawUrlOrFile) return null;
  const trimmed = rawUrlOrFile.trim();
  if (!trimmed) return null;
  if (trimmed.includes("file=")) {
    try {
      const parsed = new URL(trimmed, "http://localhost");
      const f = parsed.searchParams.get("file");
      return f ? path.basename(f) : null;
    } catch {
      return null;
    }
  }
  const withoutQuery = trimmed.split("?")[0];
  return path.basename(withoutQuery) || null;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ bookingCode: string }> }
) {
  try {
    const { bookingCode } = await params;
    const { searchParams } = new URL(request.url);
    const requestedFile = searchParams.get("file");

    const db = await getServerDbClient();
    const { data: booking, error } = await (db.from("bookings") as any)
      .select("booking_code, customer_id, agent_id, payment_proof_url")
      .eq("booking_code", bookingCode)
      .maybeSingle();

    if (error || !booking) {
      return NextResponse.json(
        { error: "Bukti pembayaran pesanan tidak ditemukan." },
        { status: 404 }
      );
    }

    const authz = await authorizeBookingAccess(request, {
      booking_code: booking.booking_code,
      customer_id: booking.customer_id,
      agent_id: booking.agent_id,
    });

    if (!authz.authorized) {
      return NextResponse.json(
        { error: "Akses ditolak: Anda tidak berwenang melihat bukti pembayaran ini." },
        { status: 403 }
      );
    }

    const safeFile =
      (requestedFile ? path.basename(requestedFile) : null) ||
      extractProofFilename(booking.payment_proof_url);

    if (
      !safeFile ||
      !/^[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(safeFile)
    ) {
      return NextResponse.json(
        { error: "File bukti pembayaran belum tersedia." },
        { status: 404 }
      );
    }

    try {
      const localPath = path.join(process.cwd(), "public", "uploads", "proofs", safeFile);
      const localBuffer = await fs.readFile(localPath);
      return new Response(localBuffer, {
        status: 200,
        headers: {
          "Content-Type": mimeFromFilename(safeFile),
          "Cache-Control": "no-store, max-age=0",
        },
      });
    } catch {
      // Fallback to Supabase Storage bucket below
    }

    if (hasServiceRoleKey()) {
      try {
        const serviceClient = createAdminClient();
        const objectPaths = [safeFile, `${bookingCode}/${safeFile}`];
        for (const objPath of objectPaths) {
          const { data: blob, error: dlErr } = await serviceClient.storage
            .from("payment-proofs")
            .download(objPath);
          if (!dlErr && blob) {
            const buf = await blob.arrayBuffer();
            return new Response(buf, {
              status: 200,
              headers: {
                "Content-Type": blob.type || mimeFromFilename(safeFile),
                "Cache-Control": "no-store, max-age=0",
              },
            });
          }
        }
      } catch {
        // Fall through to 404
      }
    }

    return NextResponse.json(
      { error: "File bukti pembayaran tidak ditemukan di storage." },
      { status: 404 }
    );
  } catch {
    return NextResponse.json(
      { error: "Gagal memuat file bukti pembayaran." },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ bookingCode: string }> }
) {
  try {
    const { bookingCode } = await params;

    await expireBookingIfNeeded(bookingCode);

    const db = await getServerDbClient();
    const { data: booking, error: fetchErr } = await (db.from("bookings") as any)
      .select(
        "id, booking_code, customer_id, agent_id, customer_name, customer_email, total_amount, payment_status, payment_expired_at"
      )
      .eq("booking_code", bookingCode)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json(
        { success: false, error: `Gagal membaca data pesanan: ${fetchErr.message}` },
        { status: 500 }
      );
    }

    if (!booking) {
      return NextResponse.json(
        { success: false, error: "Pesanan tidak ditemukan." },
        { status: 404 }
      );
    }

    const authz = await authorizeBookingAccess(request, {
      booking_code: booking.booking_code,
      customer_id: booking.customer_id,
      agent_id: booking.agent_id,
    });

    if (!authz.authorized) {
      return NextResponse.json(
        {
          success: false,
          error: "Akses ditolak: Anda tidak berwenang mengunggah bukti untuk pesanan ini.",
        },
        { status: 403 }
      );
    }

    if (booking.payment_status === "PAID") {
      return NextResponse.json(
        { success: false, error: "Pesanan ini sudah lunas dan terverifikasi." },
        { status: 409 }
      );
    }

    if (booking.payment_status === "WAITING_VERIFICATION") {
      return NextResponse.json(
        {
          success: false,
          error: "Bukti pembayaran sudah terkirim dan sedang menunggu verifikasi Admin.",
        },
        { status: 409 }
      );
    }

    if (booking.payment_status !== "UNPAID") {
      return NextResponse.json(
        { success: false, error: "Pesanan sudah kedaluwarsa atau dibatalkan." },
        { status: 409 }
      );
    }

    if (
      booking.payment_expired_at &&
      new Date(booking.payment_expired_at).getTime() <= Date.now()
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Batas waktu pembayaran telah habis. Silakan buat reservasi baru.",
        },
        { status: 409 }
      );
    }

    const formData = await request.formData().catch(() => null);
    const file = formData?.get("file");
    if (!file || !(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { success: false, error: "File screenshot bukti pembayaran wajib dipilih." },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { success: false, error: "Ukuran file terlalu besar. Maksimal 5 MB." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const format = detectSafeImageFormat(bytes);

    if (!format || !ALLOWED_MIME_TYPES.has(format.mime)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Format file tidak valid. Hanya gambar asli JPG, PNG, atau WEBP yang diizinkan.",
        },
        { status: 400 }
      );
    }

    const safeCode = bookingCode.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
    const randomFilename = `proof-${safeCode}-${crypto.randomUUID()}.${format.ext}`;
    let storedUrl = "";

    if (hasServiceRoleKey()) {
      try {
        const serviceClient = createAdminClient();
        const { error: uploadErr } = await serviceClient.storage
          .from("payment-proofs")
          .upload(randomFilename, bytes, {
            contentType: format.mime,
            upsert: false,
          });
        if (!uploadErr) {
          const { data: pub } = serviceClient.storage
            .from("payment-proofs")
            .getPublicUrl(randomFilename);
          if (pub?.publicUrl) {
            storedUrl = pub.publicUrl;
          }
        }
      } catch {
        // Fallback to local storage below
      }
    }

    if (!storedUrl) {
      const uploadDir = path.join(process.cwd(), "public", "uploads", "proofs");
      await fs.mkdir(uploadDir, { recursive: true });
      await fs.writeFile(path.join(uploadDir, randomFilename), bytes);
      storedUrl = `/api/bookings/${encodeURIComponent(safeCode)}/proof?file=${encodeURIComponent(randomFilename)}`;
    }

    let uploaderId: string | null = booking.customer_id || null;
    try {
      const authClient = await createClient();
      const {
        data: { user },
      } = await authClient.auth.getUser();
      if (user?.id) uploaderId = user.id;
    } catch {
      // Guest token upload
    }

    const { data: rpcResult, error: rpcErr } = await (db.rpc as any)(
      "submit_payment_proof_atomic",
      {
        p_booking_code: bookingCode,
        p_proof_url: storedUrl,
        p_uploader_id: uploaderId,
      }
    );

    const nowIso = new Date().toISOString();

    if (rpcErr) {
      const { error: fallbackErr } = await (db.from("bookings") as any)
        .update({
          payment_status: "WAITING_VERIFICATION",
          payment_proof_url: storedUrl,
          payment_proof_uploaded_at: nowIso,
          payment_rejection_reason: null,
          updated_at: nowIso,
        })
        .eq("id", booking.id)
        .eq("payment_status", "UNPAID");

      if (fallbackErr) {
        return NextResponse.json(
          { success: false, error: `Gagal menyimpan bukti bayar: ${rpcErr.message}` },
          { status: 500 }
        );
      }
    } else if (!rpcResult?.ok) {
      return NextResponse.json(
        {
          success: false,
          error: rpcResult?.error || "Gagal memperbarui status bukti bayar.",
        },
        { status: Number(rpcResult?.httpStatus || 400) }
      );
    }

    await logUserActivity({
      userId: uploaderId,
      userEmail: booking.customer_email || null,
      action: "UPLOAD_PAYMENT_PROOF",
      description: `Mengunggah bukti bayar QRIS untuk pesanan ${bookingCode}`,
      metadata: {
        bookingCode,
        proofUrl: storedUrl,
        amount: Number(booking.total_amount || 0),
      },
    });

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
          customerName: booking.customer_name || "Wisatawan",
          bookingCode,
          tripTitle: "Verifikasi Bukti Transfer QRIS",
          pax: 1,
          totalAmount: Number(booking.total_amount || 0),
          expiresAt: nowIso,
        });
      }
    } catch {
      // Non-blocking alert
    }

    return NextResponse.json({
      success: true,
      bookingCode,
      status: "WAITING_VERIFICATION",
      paymentStatus: "WAITING_VERIFICATION",
      proofUrl: storedUrl,
      paymentProofUrl: storedUrl,
      uploadedAt: rpcResult?.uploadedAt || nowIso,
      message:
        "Bukti pembayaran berhasil diunggah! Pesanan kini menunggu verifikasi Admin.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal mengunggah bukti pembayaran." },
      { status: 500 }
    );
  }
}
