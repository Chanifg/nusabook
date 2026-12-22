import Link from "next/link";
import { MaterialIcon } from "@/components/ui/icon";

export default function NotFound() {
  return (
    <main className="min-h-screen bg-background text-on-surface flex items-center justify-center px-6 py-16">
      <div className="max-w-md w-full bg-surface-container-lowest rounded-2xl p-8 shadow-sm border border-outline-variant/40 text-center flex flex-col items-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-primary-fixed text-primary flex items-center justify-center">
          <MaterialIcon name="travel_explore" className="text-[36px]" />
        </div>
        <span className="font-micro-badge text-micro-badge uppercase tracking-wider font-bold px-3 py-1 rounded-full bg-surface-container-low text-outline">
          Halaman Tidak Ditemukan (404)
        </span>
        <h1 className="font-headline-md text-headline-md font-bold text-primary">
          Rute Perjalanan Tidak Ditemukan
        </h1>
        <p className="font-body-regular text-body-regular text-on-surface-variant">
          Tautan yang Anda buka mungkin sudah dipindahkan, kadaluarsa, atau alamat URL tidak sesuai.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2 w-full">
          <Link
            href="/explore"
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-on-primary font-body-semibold font-bold hover:opacity-95 transition-opacity"
          >
            <MaterialIcon name="explore" className="text-[18px]" />
            <span>Jelajah Paket Wisata</span>
          </Link>
          <Link
            href="/account"
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-surface-container-low text-primary font-body-semibold font-bold hover:bg-surface-container transition-colors"
          >
            <MaterialIcon name="receipt_long" className="text-[18px]" />
            <span>Cek Pesanan Saya</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
