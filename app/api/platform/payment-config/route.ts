import { NextResponse } from "next/server";
import {
  getPlatformSettings,
  toPublicPaymentConfig,
} from "@/lib/platform/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = await getPlatformSettings();
    return NextResponse.json({
      success: true,
      config: toPublicPaymentConfig(settings),
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: err?.message || "Gagal memuat konfigurasi pembayaran platform.",
      },
      { status: 500 }
    );
  }
}
