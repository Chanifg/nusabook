import type { Metadata } from "next";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/icon";
import {
  SITE_CONFIG,
  formatCsPhoneDisplay,
  buildCsWhatsappUrl,
} from "@/lib/config/site";

export const metadata: Metadata = {
  title: "Syarat & Ketentuan Layanan",
  description: "Syarat dan ketentuan pemesanan paket wisata serta operasional mitra travel di Nusabook.",
};

export default function SyaratKetentuanPage() {
  return (
    <main className="min-h-screen bg-background text-on-surface py-12 px-6">
      <div className="max-w-3xl mx-auto bg-surface-container-lowest rounded-2xl p-6 sm:p-10 shadow-sm border border-outline-variant/30 space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-surface-container-low pb-4">
          <div>
            <span className="font-micro-badge text-micro-badge uppercase tracking-wider font-bold text-primary">
              Dokumen Legal Publik
            </span>
            <h1 className="font-headline-md text-headline-md font-bold text-on-surface mt-1">
              Syarat &amp; Ketentuan Layanan Nusabook
            </h1>
          </div>
          <Link
            href="/explore"
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-surface-container-low text-primary font-caption font-bold shrink-0"
          >
            <MaterialIcon name="arrow_back" className="text-[16px]" />
            <span>Beranda</span>
          </Link>
        </div>

        <section className="space-y-2 text-body-regular text-on-surface-variant">
          <h2 className="font-title-sm text-title-sm font-bold text-on-surface">
            1. Reservasi &amp; Penguncian Kuota
          </h2>
          <p>
            Setiap pemesanan paket wisata akan mengunci kuota kursi secara sementara selama 20 menit. Apabila pembayaran melalui QRIS atau metode lainnya belum diselesaikan melewati batas waktu tersebut, sistem secara otomatis melepas kuota kembali ke etalase publik.
          </p>
        </section>

        <section className="space-y-2 text-body-regular text-on-surface-variant">
          <h2 className="font-title-sm text-title-sm font-bold text-on-surface">
            2. Pembayaran QRIS &amp; Batas Transaksi
          </h2>
          <p>
            Transaksi QRIS tunduk pada batas maksimal regulasi Bank Indonesia sebesar Rp 10.000.000 per transaksi. Untuk pemesanan grup melebihi nominal tersebut, peserta dapat menggunakan metode Virtual Account atau transfer bank resmi mitra.
          </p>
        </section>

        <section className="space-y-2 text-body-regular text-on-surface-variant">
          <h2 className="font-title-sm text-title-sm font-bold text-on-surface">
            3. Ketepatan Data Manifes Peserta
          </h2>
          <p>
            Pemesan wajib mengisi nama lengkap dan nomor identitas (NIK) yang sah untuk kebutuhan perizinan kawasan wisata (seperti SIMAKSI) dan perlindungan asuransi perjalanan.
          </p>
        </section>

        <section className="space-y-2 text-body-regular text-on-surface-variant">
          <h2 className="font-title-sm text-title-sm font-bold text-on-surface">
            4. Identitas Pengelola, Layanan Bantuan &amp; Pengaduan
          </h2>
          <p>
            Platform ini dikelola oleh <strong className="text-on-surface">{SITE_CONFIG.companyName}</strong> ({SITE_CONFIG.companyAddress}). Untuk kendala transaksi atau pertanyaan layanan, hubungi tim layanan pelanggan melalui email{" "}
            <strong className="text-on-surface">{SITE_CONFIG.csEmail}</strong> atau{" "}
            <a
              href={buildCsWhatsappUrl("Halo CS Nusabook, saya membutuhkan bantuan terkait layanan.")}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary font-semibold underline"
            >
              WhatsApp resmi concierge ({formatCsPhoneDisplay()})
            </a>.
          </p>
        </section>
      </div>
    </main>
  );
}
