"use client";

import Link from "next/link";
import { MaterialIcon } from "@/components/ui/icon";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="min-h-screen bg-background text-on-surface flex items-center justify-center px-6 py-16">
      <div className="max-w-md w-full bg-surface-container-lowest rounded-2xl p-8 shadow-sm border border-outline-variant/40 text-center flex flex-col items-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-error-container text-on-error-container flex items-center justify-center">
          <MaterialIcon name="error_outline" className="text-[36px]" />
        </div>
        <h1 className="font-headline-md text-headline-md font-bold text-primary">
          Terjadi Gangguan Sementara
        </h1>
        <p className="font-body-regular text-body-regular text-on-surface-variant">
          Sistem mengalami kendala saat memuat halaman. Data transaksi Anda tetap aman; silakan muat ulang atau kembali ke beranda.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2 w-full">
          <button
            type="button"
            onClick={() => reset()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-secondary-container text-on-secondary font-body-semibold font-bold hover:bg-secondary transition-colors cursor-pointer"
          >
            <MaterialIcon name="refresh" className="text-[18px]" />
            <span>Muat Ulang Halaman</span>
          </button>
          <Link
            href="/explore"
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-surface-container-low text-primary font-body-semibold font-bold hover:bg-surface-container transition-colors"
          >
            <span>Kembali ke Explore</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
