import { NextResponse } from "next/server";
import { getServerDbClient } from "@/lib/supabase/admin";
import { authorizeBookingAccess } from "@/lib/security/booking-auth";

const ALLOWED_QRIS_HOSTS = new Set([
  "api.qrserver.com",
  "tripay.co.id",
  "sandbox.tripay.co.id",
  "assets.tripay.co.id",
]);

function getSafeQrisUrl(rawUrl: string | undefined | null, bookingCode: string): string {
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === "https:" && ALLOWED_QRIS_HOSTS.has(parsed.hostname)) {
        return parsed.toString();
      }
    } catch {
      // Fallback below
    }
  }
  const safePayload = encodeURIComponent(`NUSABOOK-QRIS-${bookingCode}`);
  return `https://api.qrserver.com/v1/create-qr-code/?size=360x360&data=${safePayload}`;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawCode = searchParams.get("bookingCode") || "";
    const bookingCode = rawCode.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
    const isDownload = searchParams.get("download") === "1";

    if (!bookingCode) {
      return NextResponse.json(
        { error: "Parameter bookingCode wajib diisi." },
        { status: 400 }
      );
    }

    const supabase = await getServerDbClient();
    const { data: bData, error } = await (supabase.from("bookings") as any)
      .select("booking_code, customer_id, agent_id, payment_reference, payments(qris_url)")
      .eq("booking_code", bookingCode)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: `Gagal membaca QRIS pesanan: ${error.message}` },
        { status: 500 }
      );
    }

    if (!bData) {
      return NextResponse.json(
        { error: "Kode pesanan tidak ditemukan." },
        { status: 404 }
      );
    }

    const authz = await authorizeBookingAccess(request, {
      booking_code: bData.booking_code,
      customer_id: bData.customer_id,
      agent_id: bData.agent_id,
    });

    if (!authz.authorized) {
      return NextResponse.json(
        { error: "Akses QRIS ditolak: Token akses pesanan tidak valid." },
        { status: 403 }
      );
    }

    const payRow = Array.isArray(bData.payments) ? bData.payments[0] : bData.payments;
    const upstreamUrl = getSafeQrisUrl(payRow?.qris_url, bookingCode);
    const upstreamRes = await fetch(upstreamUrl, { cache: "no-store" });

    if (!upstreamRes.ok) {
      return NextResponse.json(
        { error: "Gagal mengambil gambar QRIS dari server gateway." },
        { status: 502 }
      );
    }

    const imageBuffer = await upstreamRes.arrayBuffer();
    const contentType = upstreamRes.headers.get("content-type") || "image/png";
    const disposition = isDownload
      ? `attachment; filename="QRIS-${bookingCode}.png"`
      : `inline; filename="QRIS-${bookingCode}.png"`;

    return new Response(imageBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": disposition,
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memproses gambar QRIS." },
      { status: 500 }
    );
  }
}
