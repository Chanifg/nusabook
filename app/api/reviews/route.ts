import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export interface TripReviewItem {
  id: string;
  bookingCode: string;
  packageSlug: string;
  customerName: string;
  rating: number;
  tags: string[];
  comment: string;
  createdAt: string;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const packageSlug = searchParams.get("packageSlug");

  try {
    const supabase = await createClient();
    let query = (supabase.from("reviews" as any) as any)
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20);

    if (packageSlug) {
      query = query.eq("package_slug", packageSlug);
    }

    const { data, error } = await query;
    if (error) {
      if (/does not exist|schema cache|reviews/i.test(error.message || "")) {
        return NextResponse.json({
          reviews: [],
          averageRating: 0,
          totalReviews: 0,
        });
      }
      return NextResponse.json(
        { reviews: [], averageRating: 0, totalReviews: 0, error: error.message },
        { status: 500 }
      );
    }

    const dbReviews: TripReviewItem[] = (Array.isArray(data) ? data : []).map((r: any) => ({
      id: r.id,
      bookingCode: r.booking_code,
      packageSlug: r.package_slug || packageSlug || "",
      customerName: r.customer_name || "Wisatawan Terverifikasi",
      rating: Number(r.rating || 5),
      tags: Array.isArray(r.tags) ? r.tags : ["Terverifikasi"],
      comment: r.comment || "",
      createdAt: r.created_at || new Date().toISOString(),
    }));

    const averageRating =
      dbReviews.length > 0
        ? Number(
            (
              dbReviews.reduce((acc, item) => acc + item.rating, 0) / dbReviews.length
            ).toFixed(1)
          )
        : 0;

    return NextResponse.json({
      reviews: dbReviews,
      averageRating,
      totalReviews: dbReviews.length,
    });
  } catch (err: any) {
    return NextResponse.json(
      { reviews: [], averageRating: 0, totalReviews: 0, error: err?.message || "Gagal memuat ulasan" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json(
        { error: "Silakan masuk ke akun Anda terlebih dahulu untuk mengirim ulasan." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const bookingCode = String(body.bookingCode || "").trim();
    const packageSlug = String(body.packageSlug || "").trim();
    const customerName = String(body.customerName || "").trim() || "Wisatawan Nusabook";
    const comment = String(body.comment || "").trim();
    const tags = Array.isArray(body.tags) ? body.tags.map(String).slice(0, 5) : [];
    const cleanRating = Math.min(5, Math.max(1, Number(body.rating) || 5));

    if (!bookingCode || !packageSlug || !comment) {
      return NextResponse.json(
        { error: "Kode booking, paket wisata, dan isi ulasan wajib diisi." },
        { status: 400 }
      );
    }

    const { data: inserted, error: insertErr } = await (supabase.from("reviews" as any) as any)
      .insert({
        booking_code: bookingCode,
        package_slug: packageSlug,
        customer_id: user.id,
        customer_name: customerName,
        rating: cleanRating,
        tags,
        comment,
      })
      .select("*")
      .single();

    if (insertErr) {
      return NextResponse.json(
        { error: insertErr.message || "Gagal menyimpan ulasan perjalanan." },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, review: inserted }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Gagal menyimpan ulasan perjalanan." },
      { status: 400 }
    );
  }
}
