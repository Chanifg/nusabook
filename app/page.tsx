import type { Metadata } from "next";
import MarketplaceExplorePage from "./explore/page";
import { fetchPublicCatalog, type PublicCatalogItem } from "@/lib/catalog-query";

export const revalidate = 30;

export const metadata: Metadata = {
  title: "Nusabook - Booking Open Trip & Private Trip Resmi Indonesia",
  description:
    "Temukan dan pesan paket Open Trip maupun Private Trip langsung dari agen wisata lokal terverifikasi dengan kuota real-time dan pembayaran QRIS aman.",
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "Nusabook Indonesia",
    title: "Nusabook - Booking Open Trip & Private Trip Resmi Indonesia",
    description:
      "Marketplace wisata terverifikasi anti-overbooking dengan pembayaran QRIS otomatis dan E-Tiket instan.",
  },
};

export default async function HomePage() {
  let initialCatalog: PublicCatalogItem[] | undefined = undefined;
  try {
    const result = await fetchPublicCatalog();
    initialCatalog = result.catalog;
  } catch {
    initialCatalog = undefined;
  }

  return <MarketplaceExplorePage initialCatalog={initialCatalog} />;
}
