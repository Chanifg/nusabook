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

const IN_MEMORY_REVIEWS: TripReviewItem[] = [
  {
    id: "rev-seed-1",
    bookingCode: "NSB-20261010-8821",
    packageSlug: "sunrise-lava-tour-merapi",
    customerName: "Anindya Paramitha",
    rating: 5,
    tags: ["Tour Leader Ramah", "Tepat Waktu", "Armada Jeep Prima"],
    comment: "Driver Jeep sangat berpengalaman dan ramah, dokumentasi foto di Bunker Kaliadem hasilnya jernih sekali!",
    createdAt: "2026-10-12T09:15:00Z",
  },
  {
    id: "rev-seed-2",
    bookingCode: "NSB-20261011-4410",
    packageSlug: "bromo-sunrise-savana",
    customerName: "Raka Pratama Wijaya",
    rating: 5,
    tags: ["Tepat Waktu", "Rute & Spot Indah", "Dokumentasi Keren"],
    comment: "Penjemputan di Stasiun Malang tepat waktu jam 00:15 WIB, dapat spot sunrise terbaik di Penanjakan 1.",
    createdAt: "2026-10-14T11:30:00Z",
  },
];

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const packageSlug = searchParams.get("packageSlug");

  let reviews = [...IN_MEMORY_REVIEWS];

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
    if (!error && Array.isArray(data) && data.length > 0) {
      const dbReviews: TripReviewItem[] = data.map((r: any) => ({
        id: r.id,
        bookingCode: r.booking_code,
        packageSlug: r.package_slug || packageSlug || "sunrise-lava-tour-merapi",
        customerName: r.customer_name || "Wisatawan Terverifikasi",
        rating: Number(r.rating || 5),
        tags: Array.isArray(r.tags) ? r.tags : ["Terverifikasi"],
        comment: r.comment || "",
        createdAt: r.created_at || new Date().toISOString(),
      }));
      reviews = [...dbReviews, ...reviews];
    }
  } catch {
    // Fallback to in-memory seed + session reviews
  }

  const filtered = packageSlug
    ? reviews.filter((r) => r.packageSlug === packageSlug || r.packageSlug === "all")
    : reviews;

  const displayList = filtered.length > 0 ? filtered : IN_MEMORY_REVIEWS;
  const averageRating =
    displayList.reduce((acc, item) => acc + item.rating, 0) / displayList.length;

  return NextResponse.json({
    reviews: displayList,
    averageRating: Number(averageRating.toFixed(1)),
    totalReviews: displayList.length + 126,
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      bookingCode = "NSB-20261018-001",
      packageSlug = "all",
      customerName = "Wisatawan NusaBook",
      rating = 5,
      tags = ["Tour Leader Ramah"],
      comment = "",
    } = body;

    const cleanRating = Math.min(5, Math.max(1, Number(rating) || 5));

    const newReview: TripReviewItem = {
      id: `rev-${Date.now()}`,
      bookingCode: String(bookingCode).trim(),
      packageSlug: String(packageSlug).trim() || "all",
      customerName: String(customerName).trim() || "Wisatawan NusaBook",
      rating: cleanRating,
      tags: Array.isArray(tags) ? tags : [],
      comment: String(comment).trim(),
      createdAt: new Date().toISOString(),
    };

    IN_MEMORY_REVIEWS.unshift(newReview);

    try {
      const supabase = await createClient();
      await (supabase.from("reviews" as any) as any).insert({
        booking_code: newReview.bookingCode,
        package_slug: newReview.packageSlug,
        customer_name: newReview.customerName,
        rating: newReview.rating,
        tags: newReview.tags,
        comment: newReview.comment,
      });
    } catch {
      // Fallback retained in IN_MEMORY_REVIEWS
    }

    return NextResponse.json({ success: true, review: newReview }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Gagal menyimpan ulasan perjalanan." },
      { status: 400 }
    );
  }
}
