"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { MaterialIcon } from "@/components/ui/icon";

interface BookingRetrieveModalProps {
  open: boolean;
  onClose: () => void;
}

export function BookingRetrieveModal({ open, onClose }: BookingRetrieveModalProps) {
  const router = useRouter();
  const [bookingCode, setBookingCode] = useState("");
  const [contact, setContact] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");

    const cleanCode = bookingCode.trim().toUpperCase();
    const cleanContact = contact.trim();

    if (!cleanCode) {
      setErrorMessage("Mohon masukkan kode reservasi Anda.");
      return;
    }
    if (!cleanContact) {
      setErrorMessage("Mohon masukkan email atau nomor WhatsApp pemesan.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/bookings/retrieve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingCode: cleanCode,
          contact: cleanContact,
        }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success || !data?.redirectUrl) {
        setErrorMessage(
          data?.error ||
            "Pesanan tidak ditemukan atau kontak pemesan tidak sesuai."
        );
        setIsSubmitting(false);
        return;
      }

      onClose();
      router.push(data.redirectUrl);
    } catch {
      setErrorMessage("Gagal menghubungi server. Periksa koneksi Anda lalu coba lagi.");
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="retrieve-booking-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 flex flex-col gap-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
              <MaterialIcon name="confirmation_number" className="text-lg" />
            </div>
            <div>
              <h3 id="retrieve-booking-title" className="font-bold text-slate-900 text-base">
                Cek Pesanan &amp; E-Tiket
              </h3>
              <p className="text-[11px] text-slate-500">
                Akses tagihan atau E-Tiket resmi tanpa perlu login
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog cek pesanan"
            className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
          >
            <MaterialIcon name="close" className="text-lg" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <p className="text-xs text-slate-600 leading-relaxed">
            Masukkan <strong>Kode Reservasi</strong> beserta <strong>Email atau Nomor WhatsApp</strong> yang Anda gunakan saat memesan untuk memverifikasi kepemilikan tiket.
          </p>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="retrieve-code" className="text-xs font-bold text-slate-700">
              Kode Reservasi
            </label>
            <input
              id="retrieve-code"
              type="text"
              placeholder="Misal: NSB-20261224-8K4P9M2Q"
              value={bookingCode}
              onChange={(e) => setBookingCode(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary uppercase tracking-wider placeholder:normal-case placeholder:font-normal placeholder:tracking-normal"
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="retrieve-contact" className="text-xs font-bold text-slate-700">
              Email atau Nomor WhatsApp Pemesan
            </label>
            <input
              id="retrieve-contact"
              type="text"
              placeholder="Misal: nama@email.id atau 0813xxxxxxx"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary"
              required
            />
          </div>

          {errorMessage && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700 flex items-start gap-2">
              <MaterialIcon name="error_outline" className="text-base text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <MaterialIcon
                name={isSubmitting ? "hourglass_top" : "search"}
                className="text-base"
              />
              <span>{isSubmitting ? "Memverifikasi..." : "Cek Pesanan"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
