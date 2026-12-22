import type { Metadata } from "next";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/icon";
import { SITE_CONFIG } from "@/lib/config/site";

export const metadata: Metadata = {
  title: "Kebijakan Privasi & Perlindungan Data",
  description: "Kebijakan privasi dan enkripsi data penumpang sesuai UU PDP No. 27 Tahun 2022 di Nusabook.",
};

export default function KebijakanPrivasiPage() {
  return (
    <main className="min-h-screen bg-background text-on-surface py-12 px-6">
      <div className="max-w-3xl mx-auto bg-surface-container-lowest rounded-2xl p-6 sm:p-10 shadow-sm border border-outline-variant/30 space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-surface-container-low pb-4">
          <div>
            <span className="font-micro-badge text-micro-badge uppercase tracking-wider font-bold text-primary">
              UU PDP No. 27/2022
            </span>
            <h1 className="font-headline-md text-headline-md font-bold text-on-surface mt-1">
              Kebijakan Privasi Nusabook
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
            1. Data yang Kami Kumpulkan
          </h2>
          <p>
            Nusabook mengumpulkan informasi kontak pemesan (nama, email, WhatsApp) dan manifes peserta (nama lengkap, nomor identitas/NIK, kontak darurat) semata-mata untuk penerbitan E-Tiket, koordinasi keberangkatan oleh mitra travel terkait, dan pendaftaran asuransi wisata.
          </p>
        </section>

        <section className="space-y-2 text-body-regular text-on-surface-variant">
          <h2 className="font-title-sm text-title-sm font-bold text-on-surface">
            2. Enkripsi &amp; Penyamaran NIK
          </h2>
          <p>
            Nomor identitas (NIK) penumpang dienkripsi di database dan ditampilkan secara tersamar pada halaman konfirmasi, faktur, maupun daftar manifes untuk menjaga kerahasiaan data pribadi sesuai Undang-Undang Perlindungan Data Pribadi (UU PDP No. 27/2022).
          </p>
        </section>

        <section className="space-y-2 text-body-regular text-on-surface-variant">
          <h2 className="font-title-sm text-title-sm font-bold text-on-surface">
            3. Hak Pemilik Data
          </h2>
          <p>
            Pengguna dapat mengajukan pembaruan atau penghapusan data pribadi kapan saja melalui menu Akun Wisatawan atau dengan mengirim permohonan resmi ke <strong className="text-on-surface">{SITE_CONFIG.csEmail}</strong> ({SITE_CONFIG.companyName}, {SITE_CONFIG.companyCity}).
          </p>
        </section>
      </div>
    </main>
  );
}
