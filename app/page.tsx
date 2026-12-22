import type { Metadata } from "next";
import MarketplaceExplorePage from "./explore/page";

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

export default function HomePage() {
  return <MarketplaceExplorePage />;
}
