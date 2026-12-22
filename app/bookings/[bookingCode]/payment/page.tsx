"use client";

import { useState, useEffect, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MaterialIcon } from "@/components/ui/icon";
import { getPlatformPaymentAccounts } from "@/lib/payment/platform-accounts";

function formatRupiah(amount: number): string {
  return "Rp " + Math.round(amount).toLocaleString("id-ID");
}

interface BookingPaymentData {
  id: string;
  booking_code: string;
  customer_name: string;
  customer_email: string;
  customer_whatsapp: string;
  total_pax: number;
  total_amount: number;
  unique_code?: number;
  payable_amount?: number | null;
  payment_status: string;
  payment_method?: string | null;
  payment_expired_at: string;
  payment_proof_url?: string | null;
  payment_proof_uploaded_at?: string | null;
  payment_rejection_reason?: string | null;
  tripTitle?: string;
  travel_agents?: {
    business_name?: string;
    bank_name?: string;
    bank_account_number?: string;
    bank_account_name?: string;
    whatsapp_number?: string;
  } | null;
  trip_schedules?: {
    departure_date?: string;
    tour_packages?: {
      title?: string;
      destination_city?: string;
    } | null;
  } | null;
  booking_passengers?: Array<{ id?: string; full_name: string }>;
}

export default function BookingPaymentPage({
  params,
}: {
  params: Promise<{ bookingCode: string }>;
}) {
  const { bookingCode } = use(params);
  const router = useRouter();
  const defaultAccounts = getPlatformPaymentAccounts();
  const [platformAccounts, setPlatformAccounts] = useState(defaultAccounts);

  const [booking, setBooking] = useState<BookingPaymentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedMethod, setSelectedMethod] = useState<"QRIS_MANUAL" | "BANK_TRANSFER">(
    "QRIS_MANUAL"
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  // Proof upload state
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadBooking = async () => {
    try {
      const res = await fetch(`/api/bookings/${bookingCode}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.booking) {
        setFetchError(json.error || "Pesanan tidak ditemukan.");
        setLoading(false);
        return;
      }

      const b = json.booking as BookingPaymentData;
      setBooking(b);
      setLoading(false);

      if (b.payment_status === "PAID") {
        router.replace(`/bookings/${bookingCode}`);
        return;
      }

      if (b.payment_expired_at) {
        const diff = Math.max(
          0,
          Math.floor((new Date(b.payment_expired_at).getTime() - Date.now()) / 1000)
        );
        setSecondsLeft(diff);
      }
    } catch {
      setFetchError("Gagal memuat detail tagihan. Silakan muat ulang halaman.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBooking();
    fetch("/api/platform/payment-config", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (json?.success && json?.config) {
          setPlatformAccounts({
            qris: json.config.qris,
            banks:
              Array.isArray(json.config.banks) && json.config.banks.length > 0
                ? json.config.banks
                : defaultAccounts.banks,
            verificationSlaText:
              json.config.verificationSlaText ||
              defaultAccounts.verificationSlaText,
          });
        }
      })
      .catch(() => {
        // Fallback ke defaultAccounts
      });
  }, [bookingCode]);

  // Countdown timer ONLY when UNPAID
  useEffect(() => {
    if (!booking || booking.payment_status !== "UNPAID") return;
    if (secondsLeft <= 0) return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [booking?.payment_status, secondsLeft > 0]);

  // Auto-polling every 10s when WAITING_VERIFICATION to detect Super Admin approval
  useEffect(() => {
    if (!booking || booking.payment_status !== "WAITING_VERIFICATION") return;

    const poller = setInterval(() => {
      loadBooking();
    }, 10000);
    return () => clearInterval(poller);
  }, [booking?.payment_status, bookingCode]);

  const handleCopy = (value: string, key: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0] || null;
    if (!file) {
      setProofFile(null);
      setProofPreview(null);
      return;
    }

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadError("Format file harus JPG, PNG, atau WEBP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError("Ukuran file maksimal 5 MB.");
      return;
    }

    setProofFile(file);
    setProofPreview(URL.createObjectURL(file));
  };

  const handleUploadProof = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    if (!proofFile) {
      setUploadError("Silakan pilih foto/screenshot bukti transfer terlebih dahulu.");
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", proofFile);
      formData.append("paymentMethod", selectedMethod);

      const res = await fetch(`/api/bookings/${bookingCode}/proof`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal mengunggah bukti transfer.");
      }

      setBooking((prev) =>
        prev
          ? {
              ...prev,
              payment_status: "WAITING_VERIFICATION",
              payment_method: selectedMethod,
              payment_proof_url: json.paymentProofUrl,
              payment_proof_uploaded_at: json.uploadedAt,
              payment_rejection_reason: null,
            }
          : null
      );
      setProofFile(null);
      setProofPreview(null);
    } catch (err: any) {
      setUploadError(err?.message || "Gagal mengunggah bukti transfer.");
    } finally {
      setUploading(false);
    }
  };

  const handleCancelBooking = async () => {
    setCancelling(true);
    setUploadError(null);
    try {
      const res = await fetch(`/api/bookings/${bookingCode}/cancel`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal membatalkan pesanan.");
      }
      setBooking((prev) =>
        prev ? { ...prev, payment_status: "CANCELLED" } : null
      );
    } catch (err: any) {
      setUploadError(err?.message || "Gagal membatalkan pesanan.");
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <MaterialIcon name="progress_activity" className="text-3xl text-primary animate-spin" />
          <p className="text-sm text-on-surface-variant">Memuat instruksi pembayaran...</p>
        </div>
      </div>
    );
  }

  if (fetchError || !booking) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 text-center space-y-4">
          <MaterialIcon name="error" className="text-4xl text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-on-surface">Tagihan Tidak Ditemukan</h1>
          <p className="text-sm text-on-surface-variant">
            {fetchError || "Kode pesanan tidak valid atau sudah tidak tersedia."}
          </p>
          <Link
            href="/explore"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-on-primary text-sm font-bold"
          >
            Kembali ke Eksplorasi
          </Link>
        </div>
      </div>
    );
  }

  const totalAmount = Number(booking.total_amount || 0);
  const uniqueCode = Number(booking.unique_code || 0);
  const payableAmount = Number(booking.payable_amount || totalAmount + uniqueCode);
  const payableStr = Math.round(payableAmount).toLocaleString("id-ID");
  const splitIdx = uniqueCode > 0 && payableStr.length > 3 ? payableStr.length - 3 : payableStr.length;
  const amountPrefix = payableStr.slice(0, splitIdx);
  const amountUniqueSuffix = payableStr.slice(splitIdx);

  const minutes = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const seconds = String(secondsLeft % 60).padStart(2, "0");

  const tripTitle =
    booking.trip_schedules?.tour_packages?.title ||
    booking.tripTitle ||
    "Paket Wisata Nusabook";
  const agentName = booking.travel_agents?.business_name || "Mitra Travel Nusabook";
  const primaryBank = platformAccounts.banks[0];
  const agentBankAccountNumber =
    booking.travel_agents?.bank_account_number || primaryBank.accountNumber;
  const isWaiting = booking.payment_status === "WAITING_VERIFICATION";
  const isPaidAfterExpired = booking.payment_status === "PAID_AFTER_EXPIRED";
  const isExpiredOrCancelled =
    booking.payment_status === "EXPIRED" || booking.payment_status === "CANCELLED";

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col overflow-x-hidden">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-surface-container-lowest/95 backdrop-blur-md border-b border-outline-variant/20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/explore" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center font-bold">
              N
            </div>
            <span className="font-bold text-primary text-base">Nusabook</span>
          </Link>
          <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-surface-container text-on-surface">
            {booking.booking_code}
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Status Banner */}
        {isWaiting ? (
          <div className="rounded-2xl bg-blue-50 border border-blue-200 p-5 flex items-start gap-3.5">
            <MaterialIcon name="hourglass_top" className="text-2xl text-primary shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h1 className="text-base font-bold text-primary">
                Bukti Transfer Diterima - Menunggu Verifikasi Admin
              </h1>
              <p className="text-sm text-slate-700">
                {platformAccounts.verificationSlaText} Kuota kursi Anda sudah aman terkunci dan tidak akan kedaluwarsa selama proses pengecekan.
              </p>
              <p className="text-xs text-slate-500 pt-1">
                Halaman ini memeriksa status secara otomatis setiap 10 detik dan akan langsung membuka E-Ticket begitu disetujui.
              </p>
            </div>
          </div>
        ) : isPaidAfterExpired ? (
          <div className="rounded-2xl bg-amber-50 border border-amber-300 p-5 flex items-start gap-3.5">
            <MaterialIcon name="warning" className="text-2xl text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h1 className="text-base font-bold text-amber-900">
                Pembayaran Diterima Setelah Batas Waktu (PAID_AFTER_EXPIRED)
              </h1>
              <p className="text-sm text-amber-800">
                Dana Anda tercatat masuk setelah batas waktu berakhir. Tim Super Admin akan meninjau ketersediaan kursi atau memproses pengembalian dana (refund).
              </p>
            </div>
          </div>
        ) : isExpiredOrCancelled ? (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-5 flex items-start gap-3.5">
            <MaterialIcon name="cancel" className="text-2xl text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h1 className="text-base font-bold text-rose-800">
                Pesanan {booking.payment_status === "EXPIRED" ? "Kedaluwarsa" : "Dibatalkan"}
              </h1>
              <p className="text-sm text-rose-700">
                {booking.payment_rejection_reason ||
                  "Batas waktu pembayaran telah berakhir dan kuota kursi telah dilepas kembali."}
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                Selesaikan Pembayaran Sebelum
              </p>
              <h1 className="text-xl font-extrabold text-on-surface mt-0.5">
                Transfer QRIS atau Rekening Nusabook
              </h1>
            </div>
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 shrink-0">
              <MaterialIcon name="timer" className="text-xl text-amber-600" />
              <span className="font-mono text-lg font-extrabold">
                {minutes}:{seconds}
              </span>
            </div>
          </div>
        )}

        {/* Rejection Notice when returned to UNPAID */}
        {booking.payment_status === "UNPAID" && booking.payment_rejection_reason && (
          <div className="rounded-2xl bg-amber-50 border border-amber-300 p-4 flex items-start gap-3 text-sm text-amber-900">
            <MaterialIcon name="warning" className="text-xl text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Bukti transfer sebelumnya perlu diperbaiki:</p>
              <p className="mt-0.5">{booking.payment_rejection_reason}</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Payment Instructions & Proof Upload */}
          <div className="lg:col-span-7 space-y-6">
            {/* Exact Payable Amount Card */}
            <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-6 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                  Total Transfer Persis
                </span>
                {uniqueCode > 0 && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                    Termasuk kode unik +{uniqueCode}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 flex-wrap">
                <p className="text-3xl font-extrabold tracking-tight text-on-surface">
                  Rp {amountPrefix}
                  {amountUniqueSuffix && (
                    <span className="text-secondary bg-secondary-fixed/40 px-1 rounded">
                      {amountUniqueSuffix}
                    </span>
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => handleCopy(String(Math.round(payableAmount)), "amount")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-outline-variant/40 text-xs font-bold hover:bg-surface-container cursor-pointer"
                >
                  <MaterialIcon
                    name={copiedKey === "amount" ? "check" : "content_copy"}
                    className="text-sm text-primary"
                  />
                  {copiedKey === "amount" ? "Tersalin" : "Salin Nominal"}
                </button>
              </div>
              <p className="text-xs text-on-surface-variant">
                Transfer persis hingga 3 digit terakhir agar admin dapat mencocokkan mutasi Anda lebih cepat.
              </p>
            </section>

            {/* Method Selector: QRIS vs Bank Transfer */}
            {!isExpiredOrCancelled && (
              <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-6 shadow-sm space-y-5">
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-surface-container">
                  <button
                    type="button"
                    onClick={() => setSelectedMethod("QRIS_MANUAL")}
                    className={`py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      selectedMethod === "QRIS_MANUAL"
                        ? "bg-primary text-on-primary shadow-sm"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    <MaterialIcon name="qr_code_2" className="text-base" />
                    QRIS Nusabook
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMethod("BANK_TRANSFER")}
                    className={`py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      selectedMethod === "BANK_TRANSFER"
                        ? "bg-primary text-on-primary shadow-sm"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    <MaterialIcon name="account_balance" className="text-base" />
                    Transfer Rekening
                  </button>
                </div>

                {selectedMethod === "QRIS_MANUAL" ? (
                  <div className="flex flex-col items-center text-center space-y-3 py-2">
                    <div className="p-3 rounded-2xl bg-white border border-outline-variant/30 shadow-xs">
                      <img
                        src={platformAccounts.qris.imageUrl}
                        alt={`QRIS ${platformAccounts.qris.merchantName}`}
                        className="w-56 h-56 object-contain rounded-lg"
                      />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-on-surface">
                        {platformAccounts.qris.merchantName}
                      </p>
                      <p className="text-xs font-mono text-on-surface-variant">
                        NMID: {platformAccounts.qris.nmid}
                      </p>
                    </div>
                    <a
                      href={`/api/qris/image?url=${encodeURIComponent(platformAccounts.qris.imageUrl)}&download=1`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-primary/30 text-primary text-xs font-bold hover:bg-primary/5"
                    >
                      <MaterialIcon name="download" className="text-sm" />
                      Simpan / Download Gambar QRIS
                    </a>
                    <p className="text-xs text-on-surface-variant max-w-sm">
                      Pindai kode QRIS di atas melalui m-Banking atau e-Wallet (GoPay, OVO, DANA, ShopeePay), masukkan nominal persis, lalu unggah bukti transfer di bawah.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {platformAccounts.banks.map((bank) => (
                      <div
                        key={bank.id}
                        className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-xs font-bold text-primary uppercase">
                            Bank {bank.bankName}
                          </p>
                          <p className="text-lg font-mono font-extrabold text-on-surface mt-0.5">
                            {bank.accountNumber}
                          </p>
                          <p className="text-xs text-on-surface-variant">
                            a.n. {bank.accountName}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(bank.accountNumber, bank.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-outline-variant/40 bg-surface text-xs font-bold hover:bg-surface-container cursor-pointer shrink-0"
                        >
                          <MaterialIcon
                            name={copiedKey === bank.id ? "check" : "content_copy"}
                            className="text-sm text-primary"
                          />
                          {copiedKey === bank.id ? "Disalin" : "Salin"}
                        </button>
                      </div>
                    ))}
                    <p className="text-[11px] text-on-surface-variant">
                      Dana diteruskan ke rekening mitra ({agentBankAccountNumber}) setelah perjalanan dikonfirmasi melalui sistem escrow Nusabook.
                    </p>
                  </div>
                )}

                {/* Upload Proof Section */}
                {isWaiting ? (
                  <div className="pt-4 border-t border-outline-variant/20 space-y-3">
                    <p className="text-xs font-bold text-on-surface">
                      Bukti Transfer Terunggah
                    </p>
                    {booking.payment_proof_url && (
                      <a
                        href={booking.payment_proof_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-xl overflow-hidden border border-outline-variant/30 bg-surface-container-low"
                      >
                        <img
                          src={booking.payment_proof_url}
                          alt="Bukti transfer terunggah"
                          className="max-h-64 w-full object-contain"
                        />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={loadBooking}
                      className="w-full py-2.5 rounded-xl border border-primary/30 text-primary text-xs font-bold hover:bg-primary/5 cursor-pointer"
                    >
                      Saya Sudah Bayar / Cek Status
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={handleUploadProof}
                    className="pt-4 border-t border-outline-variant/20 space-y-4"
                  >
                    <div>
                      <label
                        htmlFor="proof-upload"
                        className="block text-xs font-bold uppercase tracking-wider text-on-surface mb-1.5"
                      >
                        Unggah Bukti Transfer (JPG, PNG, WEBP - Maks. 5 MB)
                      </label>
                      <input
                        id="proof-upload"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleFileChange}
                        className="block w-full text-xs text-on-surface-variant file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-primary/10 file:text-primary hover:file:bg-primary/20 cursor-pointer"
                      />
                    </div>

                    {proofPreview && (
                      <div className="rounded-xl overflow-hidden border border-outline-variant/30 bg-surface-container-low p-2">
                        <img
                          src={proofPreview}
                          alt="Pratinjau bukti transfer"
                          className="max-h-56 mx-auto object-contain rounded-lg"
                        />
                      </div>
                    )}

                    {uploadError && (
                      <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                        {uploadError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={uploading || !proofFile}
                      className="w-full py-3 px-4 rounded-xl bg-primary hover:bg-primary-hover text-on-primary text-sm font-bold shadow-sm transition disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                    >
                      {uploading ? (
                        <>
                          <MaterialIcon name="progress_activity" className="text-lg animate-spin" />
                          <span>Mengunggah Bukti Transfer...</span>
                        </>
                      ) : (
                        <>
                          <MaterialIcon name="upload_file" className="text-lg" />
                          <span>Kirim Bukti Pembayaran</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={handleCancelBooking}
                      className="w-full py-2.5 px-4 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 text-xs font-bold transition disabled:opacity-50 cursor-pointer"
                    >
                      {cancelling ? "Membatalkan Pesanan..." : "Batalkan Pesanan & Lepas Kuota"}
                    </button>
                  </form>
                )}
              </section>
            )}
          </div>

          {/* Right: Order Summary */}
          <aside className="lg:col-span-5 bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-on-surface">Ringkasan Pesanan</h2>
            <div className="space-y-2.5 text-sm">
              <div>
                <p className="text-xs text-on-surface-variant">Paket Wisata</p>
                <p className="font-bold text-on-surface">{tripTitle}</p>
              </div>
              <div>
                <p className="text-xs text-on-surface-variant">Operator Mitra</p>
                <p className="font-semibold text-on-surface">{agentName}</p>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-outline-variant/20 text-xs">
                <div>
                  <p className="text-on-surface-variant">Pemesan</p>
                  <p className="font-semibold text-on-surface">{booking.customer_name}</p>
                </div>
                <div>
                  <p className="text-on-surface-variant">Jumlah Peserta</p>
                  <p className="font-semibold text-on-surface">{booking.total_pax} Pax</p>
                </div>
              </div>
              <div className="pt-2 border-t border-outline-variant/20 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Harga Paket</span>
                  <span className="font-semibold">{formatRupiah(totalAmount)}</span>
                </div>
                {uniqueCode > 0 && (
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Kode Unik</span>
                    <span className="font-semibold text-secondary">+{formatRupiah(uniqueCode)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-2 border-t border-outline-variant/20 text-sm font-extrabold text-on-surface">
                  <span>Total Transfer</span>
                  <span>{formatRupiah(payableAmount)}</span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </main>

      <footer className="border-t border-outline-variant/20 py-4 text-center">
        <span className="font-caption text-caption text-outline">Nusabook Indonesia</span>
      </footer>
    </div>
  );
}
