import type { Metadata } from "next";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/icon";
import { SITE_CONFIG, buildCsWhatsappUrl } from "@/lib/config/site";

export const metadata: Metadata = {
  title: "Kebijakan Pembatalan & Refund",
  description: "Ketentuan pembatalan perjalanan, refund dana, dan penanganan pembayaran setelah kedaluwarsa di Nusabook.",
};

export default function KebijakanRefundPage() {
  return (
    <main className="min-h-screen bg-background text-on-surface py-12 px-6">
      <div className="max-w-3xl mx-auto bg-surface-container-lowest rounded-2xl p-6 sm:p-10 shadow-sm border border-outline-variant/30 space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-surface-container-low pb-4">
          <div>
            <span className="font-micro-badge text-micro-badge uppercase tracking-wider font-bold text-primary">
              Perlindungan Konsumen
            </span>
            <h1 className="font-headline-md text-headline-md font-bold text-on-surface mt-1">
              Kebijakan Pembatalan &amp; Refund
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
            1. Pembayaran Masuk Setelah Batas Waktu Habis (PAID_AFTER_EXPIRED)
          </h2>
          <p>
            Apabila dana QRIS atau transfer terdebet setelah masa kunci kursi 20 menit berakhir dan kuota telah dilepas kembali ke publik, sistem secara otomatis menandai transaksi dengan status <strong className="text-on-surface">PAID_AFTER_EXPIRED</strong>. Dana Anda tercatat aman untuk penjadwalan ulang (apabila kuota tersedia) atau pengembalian dana (refund) penuh 100% melalui tim Admin Nusabook.
          </p>
        </section>

        <section className="space-y-2 text-body-regular text-on-surface-variant">
          <h2 className="font-title-sm text-title-sm font-bold text-on-surface">
            2. Pembatalan oleh Wisatawan
          </h2>
          <p>
            Ketentuan persentase refund akibat pembatalan sepihak oleh wisatawan mengikuti kebijakan masing-masing operator mitra travel yang tercantum pada detail paket wisata sebelum checkout.
          </p>
        </section>

        <section className="space-y-2 text-body-regular text-on-surface-variant">
          <h2 className="font-title-sm text-title-sm font-bold text-on-surface">
            3. Pembatalan oleh Operator atau Force Majeure
          </h2>
          <p>
            Apabila perjalanan dibatalkan oleh operator mitra atau akibat keadaan kahar (cuaca ekstrem atau penutupan jalur resmi taman nasional), wisatawan berhak memperoleh pengembalian dana penuh atau penjadwalan ulang tanpa biaya tambahan. Hubungi CS {SITE_CONFIG.companyName} di{" "}
            <strong className="text-on-surface">{SITE_CONFIG.csEmail}</strong> atau{" "}
            <a
              href={buildCsWhatsappUrl("Halo CS Nusabook, saya ingin mengajukan pembatalan atau refund pesanan.")}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary font-semibold underline"
            >
              WhatsApp CS
            </a>{" "}
            dengan menyertakan kode booking Anda.
          </p>
        </section>
      </div>
    </main>
  );
}
