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
    <html lang="id">
      <body className="antialiased min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center px-6 py-16">
        <div className="max-w-md w-full bg-white rounded-2xl p-8 shadow-sm border border-slate-200 text-center flex flex-col items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center">
            <MaterialIcon name="warning" className="text-[36px]" />
          </div>
          <span className="text-xs uppercase tracking-wider font-bold px-3 py-1 rounded-full bg-slate-100 text-slate-600">
            Kesalahan Sistem (500)
          </span>
          <h1 className="text-xl font-bold text-slate-900">
            Layanan Sedang Mengalami Kendala
          </h1>
          <p className="text-sm text-slate-600">
            Mohon maaf, terjadi kesalahan internal pada server kami. Data pemesanan dan transaksi Anda tetap terjaga aman.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2 w-full">
            <button
              type="button"
              onClick={() => reset()}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 text-white font-bold hover:bg-amber-600 transition-colors cursor-pointer"
            >
              <span>Coba Muat Ulang</span>
            </button>
            <Link
              href="/explore"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-100 text-slate-800 font-bold hover:bg-slate-200 transition-colors"
            >
              <span>Kembali ke Beranda</span>
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}
