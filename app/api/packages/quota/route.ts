import { NextResponse } from "next/server";
import { fetchPublicCatalog } from "@/lib/catalog-query";

export async function GET() {
  try {
    const result = await fetchPublicCatalog();
    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat kuota paket dari database." },
      { status: 500 }
    );
  }
}
