"use client";

import { useState } from "react";
import Link from "next/link";
import { formatRupiah } from "@/lib/utils";
import { MaterialIcon } from "@/components/ui/icon";

export interface PayoutRecord {
  id: string;
  requestedAt: string;
  amount: number;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  status: "REQUESTED" | "APPROVED" | "TRANSFERRED" | "REJECTED";
  processedAt?: string | null;
  bankRefNumber?: string | null;
}

interface EscrowViewProps {
  businessName: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  initialSaldoTertahan: number;
  initialSaldoSiapCair: number;
  initialTotalDitransfer: number;
  initialPayouts: PayoutRecord[];
}

function formatDateTimeIndo(dateStr?: string | null): string {
  if (!dateStr) return "-";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

export function EscrowView({
  businessName,
  bankName,
  bankAccountNumber,
  bankAccountName,
  initialSaldoTertahan,
  initialSaldoSiapCair,
  initialTotalDitransfer,
  initialPayouts,
}: EscrowViewProps) {
  const [saldoTertahan, setSaldoTertahan] = useState(initialSaldoTertahan);
  const [saldoSiapCair, setSaldoSiapCair] = useState(initialSaldoSiapCair);
  const [totalDitransfer] = useState(initialTotalDitransfer);
  const [payouts, setPayouts] = useState<PayoutRecord[]>(initialPayouts);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const amountNum = Number(withdrawAmount);

    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setErrorMessage("Masukkan nominal pencairan yang valid.");
      return;
    }

    if (amountNum > saldoSiapCair) {
      setErrorMessage("Nominal penarikan melebihi saldo yang siap dicairkan.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/payouts/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: amountNum, notes: notes.trim() || undefined }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal mengajukan pencairan dana.");
      }

      const p = json.payout;
      const createdRecord: PayoutRecord = {
        id: p.id,
        requestedAt: p.requested_at || new Date().toISOString(),
        amount: Number(p.amount || amountNum),
        bankName: p.bank_name || bankName,
        accountNumber: p.bank_account_number || bankAccountNumber,
        accountHolder: p.bank_account_name || bankAccountName,
        status: p.status || "REQUESTED",
        processedAt: p.processed_at || null,
        bankRefNumber: p.bank_reference_number || null,
      };

      setPayouts((prev) => [createdRecord, ...prev]);
      setSaldoSiapCair((prev) => Math.max(0, prev - amountNum));
      setSaldoTertahan((prev) => prev + amountNum);
      setWithdrawAmount("");
      setNotes("");
      setIsModalOpen(false);
      showToast(
        `Pengajuan pencairan ${formatRupiah(amountNum)} berhasil dikirim ke Super Admin.`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || "Gagal mengirim pengajuan pencairan.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col w-full gap-space-lg">
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-900 text-white shadow-2xl text-xs font-bold">
          <MaterialIcon name="check_circle" className="text-emerald-400 text-base" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header & Breadcrumbs */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm">
        <div className="space-y-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-on-surface-variant">
            <Link href="/dashboard" className="hover:text-primary transition-colors">
              Dashboard
            </Link>
            <MaterialIcon name="chevron_right" className="text-sm" />
            <span className="font-semibold text-primary">Keuangan &amp; Escrow Vault</span>
          </nav>
          <h1 className="text-2xl font-extrabold text-on-surface tracking-tight">
            Keuangan &amp; Escrow Vault
          </h1>
          <p className="text-xs sm:text-sm text-on-surface-variant">
            Rekening pencairan aktif untuk <strong className="text-on-surface">{businessName}</strong>:{" "}
            {bankName ? `${bankName} ${bankAccountNumber} (a.n. ${bankAccountName})` : "Belum diatur di Profil Usaha"}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <a
            href="/api/financials/export"
            download="laporan-keuangan-nusabook.csv"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold transition-colors"
          >
            <MaterialIcon name="table_chart" className="text-base" />
            Unduh Rekap CSV
          </a>
          <button
            type="button"
            disabled={saldoSiapCair <= 0}
            onClick={() => {
              setWithdrawAmount(String(Math.round(saldoSiapCair)));
              setErrorMessage(null);
              setIsModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-bold shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <MaterialIcon name="payments" className="text-base" />
            Ajukan Pencairan Dana
          </button>
        </div>
      </section>

      {/* Balance Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-sm">
          <p className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
            Saldo Siap Cair (Net 98%)
          </p>
          <p className="text-2xl font-extrabold text-primary mt-2">
            {formatRupiah(saldoSiapCair)}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            Dapat diajukan untuk transfer ke rekening mitra.
          </p>
        </div>

        <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-sm">
          <p className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
            Dalam Proses Pencairan
          </p>
          <p className="text-2xl font-extrabold text-amber-600 mt-2">
            {formatRupiah(saldoTertahan)}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            Menunggu persetujuan dan transfer Super Admin.
          </p>
        </div>

        <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-sm">
          <p className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
            Total Sudah Ditransfer
          </p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-2">
            {formatRupiah(totalDitransfer)}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            Akumulasi dana yang telah dicairkan ke rekening Anda.
          </p>
        </div>
      </section>

      {/* Payout History Table */}
      <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-outline-variant/20">
          <h2 className="text-base font-bold text-on-surface">
            Riwayat Pengajuan Pencairan (Payout)
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Tersinkronisasi langsung dengan tabel agent_payouts dan konsol Super Admin.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low/70 border-b border-outline-variant/20 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                <th className="py-3 px-4">Tanggal Pengajuan</th>
                <th className="py-3 px-4">Nominal</th>
                <th className="py-3 px-4">Rekening Tujuan</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Referensi Bank</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/20 text-sm">
              {payouts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-on-surface-variant">
                    Belum ada riwayat pengajuan pencairan dana.
                  </td>
                </tr>
              ) : (
                payouts.map((p) => (
                  <tr key={p.id} className="hover:bg-surface-container-low/50">
                    <td className="py-3.5 px-4 text-xs text-on-surface">
                      <p className="font-semibold">{formatDateTimeIndo(p.requestedAt)}</p>
                      <p className="font-mono text-[11px] text-on-surface-variant">{p.id.slice(0, 8)}</p>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-on-surface">
                      {formatRupiah(p.amount)}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <p className="font-semibold text-on-surface">
                        {p.bankName} {p.accountNumber}
                      </p>
                      <p className="text-on-surface-variant">a.n. {p.accountHolder}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold ${
                          p.status === "TRANSFERRED"
                            ? "bg-emerald-50 text-emerald-700"
                            : p.status === "REJECTED"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-on-surface-variant">
                      {p.bankRefNumber || "-"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Request Payout Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface-container-lowest p-6 shadow-xl border border-outline-variant/30 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-on-surface">
                  Ajukan Pencairan Dana
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Saldo siap cair: {formatRupiah(saldoSiapCair)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-on-surface-variant hover:text-on-surface"
              >
                <MaterialIcon name="close" className="text-xl" />
              </button>
            </div>

            {errorMessage && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleRequestPayout} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  Nominal Pencairan (Rp)
                </label>
                <input
                  type="number"
                  min={10000}
                  max={Math.round(saldoSiapCair)}
                  required
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Pencairan hasil trip akhir pekan"
                  className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant/30 text-xs font-semibold text-on-surface-variant hover:bg-surface-container"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-container disabled:opacity-60 cursor-pointer"
                >
                  {isSubmitting ? "Mengirim..." : "Kirim Pengajuan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
