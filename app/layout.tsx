import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { SITE_CONFIG } from "@/lib/config/site";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_CONFIG.appUrl),
  title: {
    default: "Nusabook - Marketplace & SaaS Tour & Travel Terpercaya Indonesia",
    template: "%s | Nusabook Indonesia",
  },
  description:
    "Platform pemesanan Open Trip & Private Trip terverifikasi dengan pembayaran QRIS aman, anti-overbooking real-time, dan E-Tiket otomatis.",
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "Nusabook Indonesia",
    title: "Nusabook - Jelajah & Booking Paket Wisata Resmi Indonesia",
    description:
      "Cari Open Trip & Private Trip terbaik langsung dari operator lokal terverifikasi dengan jaminan kuota real-time dan pembayaran QRIS instan.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Nusabook Indonesia",
    description:
      "Marketplace & sistem reservasi paket wisata anti-overbooking untuk UMKM Tour & Travel.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={plusJakartaSans.variable}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200"
        />
      </head>
      <body className={`antialiased min-h-screen flex flex-col font-body-regular text-body-regular text-on-surface bg-background ${plusJakartaSans.className}`}>
        {children}
      </body>
    </html>
  );
}
