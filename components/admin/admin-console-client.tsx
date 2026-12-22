"use client";

import { useState, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MaterialIcon } from "@/components/ui/icon";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { PlatformSettingsPanel } from "@/components/admin/platform-settings-panel";
import type {
  AdminAgentRecord,
  AdminBookingRecord,
  AdminDashboardPayload,
  AdminPayoutRecord,
} from "@/lib/admin/auth";
import type { AdminTabKey } from "@/components/admin/admin-shell";

const VALID_TABS: AdminTabKey[] = [
  "overview",
  "kyc",
  "payout",
  "transactions",
  "audit",
  "settings",
];

function formatRupiah(amount: number): string {
  return "Rp " + Math.round(amount).toLocaleString("id-ID");
}

function formatDateIndo(dateStr: string | null): string {
  if (!dateStr) return "-";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

function AdminConsoleInner({
  initialData,
}: {
  initialData: AdminDashboardPayload;
}) {
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab") as AdminTabKey | null;
  const activeTab: AdminTabKey =
    rawTab && VALID_TABS.includes(rawTab) ? rawTab : "overview";
  const headerSearch = (searchParams.get("q") || "").toLowerCase().trim();

  const [data, setData] = useState<AdminDashboardPayload>(initialData);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);

  // KYC / Agent states
  const [agentSearch, setAgentSearch] = useState("");
  const [agentFilter, setAgentFilter] = useState<
    "all" | "verified" | "unverified" | "inactive"
  >("all");
  const [updatingAgentId, setUpdatingAgentId] = useState<string | null>(null);
  const [selectedAgent, setSelectedAgent] = useState<AdminAgentRecord | null>(
    null
  );

  // Payout states
  const [payoutFilter, setPayoutFilter] = useState<
    "all" | "REQUESTED" | "TRANSFERRED" | "REJECTED"
  >("all");
  const [selectedPayout, setSelectedPayout] =
    useState<AdminPayoutRecord | null>(null);
  const [payoutRefInput, setPayoutRefInput] = useState("");
  const [payoutNotesInput, setPayoutNotesInput] = useState("");
  const [processingPayoutId, setProcessingPayoutId] = useState<string | null>(
    null
  );

  // Transactions states
  const [txStatusFilter, setTxStatusFilter] = useState<
    | "all"
    | "WAITING_VERIFICATION"
    | "PAID_AFTER_EXPIRED"
    | "PAID"
    | "UNPAID"
    | "EXPIRED"
    | "CANCELLED"
  >("all");
  const [selectedBooking, setSelectedBooking] =
    useState<AdminBookingRecord | null>(null);
  const [verifyReasonInput, setVerifyReasonInput] = useState("");
  const [verifyingBookingId, setVerifyingBookingId] = useState<string | null>(
    null
  );

  const showToast = (
    message: string,
    type: "success" | "error" = "success"
  ) => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4500);
  };

  const handleSyncData = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal menyinkronkan data.");
      }
      setData(json.data);
      showToast("Data platform berhasil disinkronkan dari Supabase.");
    } catch (err: any) {
      showToast(err?.message || "Gagal menyinkronkan data.", "error");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleUpdateAgent = async (
    agent: AdminAgentRecord,
    payload: { verified?: boolean; isActive?: boolean }
  ) => {
    setUpdatingAgentId(agent.id);
    try {
      const res = await fetch(`/api/admin/agents/${agent.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal memperbarui status mitra.");
      }

      setData((prev) => {
        const nextAgents = prev.agents.map((a) =>
          a.id === agent.id
            ? {
                ...a,
                isVerified:
                  payload.verified !== undefined
                    ? payload.verified
                    : a.isVerified,
                isActive:
                  payload.isActive !== undefined
                    ? payload.isActive
                    : a.isActive,
              }
            : a
        );
        return {
          ...prev,
          agents: nextAgents,
          metrics: {
            ...prev.metrics,
            totalAgents: nextAgents.length,
            verifiedAgents: nextAgents.filter((a) => a.isVerified).length,
            unverifiedAgents: nextAgents.filter((a) => !a.isVerified).length,
            activeAgents: nextAgents.filter((a) => a.isActive).length,
          },
        };
      });

      if (selectedAgent?.id === agent.id) {
        setSelectedAgent((prev) =>
          prev
            ? {
                ...prev,
                isVerified:
                  payload.verified !== undefined
                    ? payload.verified
                    : prev.isVerified,
                isActive:
                  payload.isActive !== undefined
                    ? payload.isActive
                    : prev.isActive,
              }
            : null
        );
      }

      showToast(json.message || "Status mitra berhasil diperbarui.");
    } catch (err: any) {
      showToast(err?.message || "Gagal memperbarui mitra.", "error");
    } finally {
      setUpdatingAgentId(null);
    }
  };

  const handleProcessPayout = async (action: "approve" | "reject") => {
    if (!selectedPayout) return;
    setProcessingPayoutId(selectedPayout.id);

    try {
      const res = await fetch(
        `/api/admin/payouts/${selectedPayout.id}/approve`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            bankRefNumber: payoutRefInput.trim() || undefined,
            notes: payoutNotesInput.trim() || undefined,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal memproses payout.");
      }

      setData((prev) => {
        const nextPayouts = prev.payouts.map((p) =>
          p.id === selectedPayout.id
            ? {
                ...p,
                status: json.status,
                bankReferenceNumber: json.bankRefNumber,
                processedAt: json.transferredAt,
                notes: json.payout?.notes || p.notes,
              }
            : p
        );
        const pending = nextPayouts.filter((p) => p.status === "REQUESTED");
        return {
          ...prev,
          payouts: nextPayouts,
          metrics: {
            ...prev.metrics,
            pendingPayoutCount: pending.length,
            pendingPayoutAmount: pending.reduce((acc, p) => acc + p.amount, 0),
          },
        };
      });

      showToast(json.message || "Payout berhasil diproses.");
      setSelectedPayout(null);
      setPayoutRefInput("");
      setPayoutNotesInput("");
    } catch (err: any) {
      showToast(err?.message || "Gagal memproses payout.", "error");
    } finally {
      setProcessingPayoutId(null);
    }
  };

  const handleResolveFlagged = async (
    bookingCode: string,
    resolution: "CONFIRM_MANUAL" | "REFUND"
  ) => {
    setVerifyingBookingId(bookingCode);
    try {
      const res = await fetch(`/api/admin/bookings/${bookingCode}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resolution }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal memproses resolusi PAID_AFTER_EXPIRED.");
      }
      const nextStatus = resolution === "CONFIRM_MANUAL" ? "PAID" : "REFUNDED";
      setData((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) =>
          b.bookingCode === bookingCode ? { ...b, paymentStatus: nextStatus } : b
        ),
      }));
      showToast(json.message || `Status ${bookingCode} diperbarui menjadi ${nextStatus}.`);
    } catch (err: any) {
      showToast(err?.message || "Gagal memproses resolusi.", "error");
    } finally {
      setVerifyingBookingId(null);
    }
  };

  const handleVerifyBookingPayment = async (
    action: "approve" | "request_reupload" | "reject_cancel"
  ) => {
    if (!selectedBooking) return;
    setVerifyingBookingId(selectedBooking.id);
    try {
      const res = await fetch(
        `/api/admin/bookings/${selectedBooking.id}/verify-payment`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            reason: verifyReasonInput.trim() || undefined,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal memproses validasi pembayaran.");
      }

      setData((prev) => {
        const nextBookings = prev.bookings.map((b) =>
          b.id === selectedBooking.id
            ? {
                ...b,
                paymentStatus: json.status,
                paymentRejectionReason: json.reason || null,
              }
            : b
        );
        const paidList = nextBookings.filter((b) => b.paymentStatus === "PAID");
        const waitingList = nextBookings.filter(
          (b) => b.paymentStatus === "WAITING_VERIFICATION"
        );
        return {
          ...prev,
          bookings: nextBookings,
          metrics: {
            ...prev.metrics,
            paidBookings: paidList.length,
            pendingPaymentCount: waitingList.length,
            totalGmv: paidList.reduce((acc, b) => acc + b.totalAmount, 0),
            totalPlatformFee: paidList.reduce(
              (acc, b) => acc + b.platformFee,
              0
            ),
            totalAgentEscrow: paidList.reduce(
              (acc, b) => acc + b.agentPayoutAmount,
              0
            ),
          },
        };
      });

      showToast(json.message || "Status pembayaran berhasil diperbarui.");
      setSelectedBooking(null);
      setVerifyReasonInput("");
    } catch (err: any) {
      showToast(
        err?.message || "Gagal memproses validasi pembayaran.",
        "error"
      );
    } finally {
      setVerifyingBookingId(null);
    }
  };

  const effectiveAgentQuery = (agentSearch || headerSearch).toLowerCase().trim();

  const filteredAgents = useMemo(() => {
    return data.agents.filter((a) => {
      if (effectiveAgentQuery) {
        const match =
          a.businessName.toLowerCase().includes(effectiveAgentQuery) ||
          a.ownerName.toLowerCase().includes(effectiveAgentQuery) ||
          a.city.toLowerCase().includes(effectiveAgentQuery) ||
          a.slug.toLowerCase().includes(effectiveAgentQuery) ||
          a.bankAccountNumber.toLowerCase().includes(effectiveAgentQuery);
        if (!match) return false;
      }
      if (agentFilter === "verified" && !a.isVerified) return false;
      if (agentFilter === "unverified" && a.isVerified) return false;
      if (agentFilter === "inactive" && a.isActive) return false;
      return true;
    });
  }, [data.agents, effectiveAgentQuery, agentFilter]);

  const filteredPayouts = useMemo(() => {
    return data.payouts.filter((p) => {
      if (headerSearch) {
        const match =
          p.agentName.toLowerCase().includes(headerSearch) ||
          p.bankAccountNumber.toLowerCase().includes(headerSearch) ||
          (p.bankReferenceNumber || "").toLowerCase().includes(headerSearch);
        if (!match) return false;
      }
      if (payoutFilter !== "all" && p.status !== payoutFilter) return false;
      return true;
    });
  }, [data.payouts, headerSearch, payoutFilter]);

  const filteredBookings = useMemo(() => {
    return data.bookings.filter((b) => {
      if (headerSearch) {
        const match =
          b.bookingCode.toLowerCase().includes(headerSearch) ||
          b.agentName.toLowerCase().includes(headerSearch) ||
          b.customerName.toLowerCase().includes(headerSearch) ||
          b.customerEmail.toLowerCase().includes(headerSearch);
        if (!match) return false;
      }
      if (txStatusFilter !== "all" && b.paymentStatus !== txStatusFilter) {
        return false;
      }
      return true;
    });
  }, [data.bookings, headerSearch, txStatusFilter]);

  const verifiedPct =
    data.metrics.totalAgents > 0
      ? Math.round(
          (data.metrics.verifiedAgents / data.metrics.totalAgents) * 100
        )
      : 0;

  return (
    <div className="space-y-6 pb-12 w-full">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-5 py-3.5 rounded-xl shadow-2xl flex items-center gap-3 border ${
            toast.type === "error"
              ? "bg-rose-950 text-white border-rose-700"
              : "bg-slate-900 text-white border-slate-700"
          }`}
        >
          <MaterialIcon
            name={toast.type === "error" ? "error" : "check_circle"}
            className={`text-xl shrink-0 ${
              toast.type === "error" ? "text-rose-400" : "text-emerald-400"
            }`}
          />
          <span className="text-xs sm:text-sm font-medium">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-2 text-slate-400 hover:text-white"
            aria-label="Tutup notifikasi"
          >
            <MaterialIcon name="close" className="text-lg" />
          </button>
        </div>
      )}

      {/* Header Banner */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span className="px-2.5 py-0.5 bg-primary text-on-primary text-[11px] font-bold uppercase tracking-wider rounded-md">
              SUPER ADMIN CONSOLE
            </span>
            <span className="text-xs text-on-surface-variant font-medium">
              • Sinkronisasi Terakhir: {formatDateIndo(data.syncedAt)}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-on-surface tracking-tight">
            {activeTab === "overview" && "Platform Overview & Monitoring"}
            {activeTab === "kyc" && "Manajemen & Verifikasi Agen Travel"}
            {activeTab === "payout" && "Ledger & Persetujuan Payout 2%"}
            {activeTab === "transactions" && "Manajemen Transaksi Nasional"}
            {activeTab === "audit" && "Audit Log & Keamanan Platform"}
            {activeTab === "settings" && "Pengaturan Operasional Platform"}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            {activeTab === "overview" &&
              "Ringkasan performa GMV nasional, akumulasi komisi 2%, dan status mitra UMKM Nusabook."}
            {activeTab === "kyc" &&
              "Otorisasi mitra agen tour & travel (is_verified) serta status keaktifan etalase marketplace."}
            {activeTab === "payout" &&
              "Verifikasi pengajuan pencairan dana escrow mitra dengan potongan komisi platform 2%."}
            {activeTab === "transactions" &&
              "Pantau seluruh reservasi tiket lintas mitra agen secara real-time."}
            {activeTab === "audit" &&
              "Jejak aktivitas sensitif, proteksi data UU PDP, dan kesiapan infrastruktur."}
            {activeTab === "settings" &&
              "Parameter komisi, batas waktu pembayaran, dan konfigurasi driver aktif."}
          </p>
        </div>

        <button
          type="button"
          onClick={handleSyncData}
          disabled={isSyncing}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/40 text-xs font-semibold text-on-surface transition-colors cursor-pointer shrink-0 disabled:opacity-60"
        >
          <MaterialIcon
            name={isSyncing ? "progress_activity" : "refresh"}
            className={`text-base ${isSyncing ? "animate-spin" : ""}`}
          />
          <span>{isSyncing ? "Menyinkronkan..." : "Sinkronkan Data"}</span>
        </button>
      </section>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-sm">
              <p className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                Total GMV Nasional
              </p>
              <p className="text-2xl font-extrabold text-on-surface mt-2">
                {formatRupiah(data.metrics.totalGmv)}
              </p>
              <p className="text-xs text-emerald-700 font-medium mt-1">
                {data.metrics.paidBookings} transaksi lunas dari{" "}
                {data.metrics.totalBookings} booking
              </p>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-sm">
              <p className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                Komisi Platform (2%)
              </p>
              <p className="text-2xl font-extrabold text-primary mt-2">
                {formatRupiah(data.metrics.totalPlatformFee)}
              </p>
              <p className="text-xs text-on-surface-variant mt-1">
                Hak mitra (98%): {formatRupiah(data.metrics.totalAgentEscrow)}
              </p>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-sm">
              <p className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                Mitra Agen Terdaftar
              </p>
              <p className="text-2xl font-extrabold text-on-surface mt-2">
                {data.metrics.totalAgents} Mitra
              </p>
              <p className="text-xs text-emerald-700 font-medium mt-1">
                {data.metrics.verifiedAgents} terverifikasi ({verifiedPct}%) •{" "}
                {data.metrics.unverifiedAgents} pending
              </p>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 shadow-sm">
              <p className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                Antrean Payout
              </p>
              <p className="text-2xl font-extrabold text-amber-600 mt-2">
                {data.metrics.pendingPayoutCount} Pengajuan
              </p>
              <p className="text-xs text-on-surface-variant mt-1">
                Total nominal: {formatRupiah(data.metrics.pendingPayoutAmount)}
              </p>
            </div>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-on-surface">
                  Mitra Menunggu Verifikasi
                </h2>
                <Link
                  href="/admin?tab=kyc"
                  className="text-xs font-bold text-primary hover:underline"
                >
                  Kelola Semua Mitra
                </Link>
              </div>
              {data.agents.filter((a) => !a.isVerified).length === 0 ? (
                <p className="text-sm text-on-surface-variant py-6 text-center">
                  Seluruh mitra terdaftar sudah terverifikasi.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.agents
                    .filter((a) => !a.isVerified)
                    .slice(0, 5)
                    .map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between p-3 rounded-xl bg-surface-container-low border border-outline-variant/20"
                      >
                        <div>
                          <p className="text-sm font-bold text-on-surface">
                            {a.businessName}
                          </p>
                          <p className="text-xs text-on-surface-variant">
                            {a.ownerName} • {a.city}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={updatingAgentId === a.id}
                          onClick={() =>
                            handleUpdateAgent(a, { verified: true })
                          }
                          className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold hover:bg-primary-hover transition cursor-pointer disabled:opacity-50"
                        >
                          Verifikasi
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-on-surface">
                  Pengajuan Payout Terbaru
                </h2>
                <Link
                  href="/admin?tab=payout"
                  className="text-xs font-bold text-primary hover:underline"
                >
                  Buka Ledger Payout
                </Link>
              </div>
              {data.payouts.length === 0 ? (
                <p className="text-sm text-on-surface-variant py-6 text-center">
                  Belum ada pengajuan pencairan dana dari mitra.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.payouts.slice(0, 5).map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between p-3 rounded-xl bg-surface-container-low border border-outline-variant/20"
                    >
                      <div>
                        <p className="text-sm font-bold text-on-surface">
                          {p.agentName}
                        </p>
                        <p className="text-xs text-on-surface-variant">
                          {p.bankName} {p.bankAccountNumber} •{" "}
                          {formatRupiah(p.netPayout)}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                          p.status === "TRANSFERRED"
                            ? "bg-emerald-50 text-emerald-700"
                            : p.status === "REJECTED"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: VERIFIKASI MITRA (KYC) */}
      {activeTab === "kyc" && (
        <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-outline-variant/20 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-on-surface">
                  Daftar Agen Travel & Status Kemitraan
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Toggle verifikasi langsung tersimpan ke tabel travel_agents di
                  Supabase.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 bg-surface-container-low p-1 rounded-xl border border-outline-variant/20">
                {(
                  [
                    { key: "all", label: `Semua (${data.agents.length})` },
                    {
                      key: "verified",
                      label: `Terverifikasi (${data.metrics.verifiedAgents})`,
                    },
                    {
                      key: "unverified",
                      label: `Belum (${data.metrics.unverifiedAgents})`,
                    },
                    {
                      key: "inactive",
                      label: `Nonaktif (${data.agents.filter((a) => !a.isActive).length})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setAgentFilter(f.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      agentFilter === f.key
                        ? "bg-primary text-on-primary shadow-sm"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <MaterialIcon
                name="search"
                className="text-xl text-on-surface-variant/60 absolute left-3.5 top-1/2 -translate-y-1/2"
              />
              <input
                type="text"
                value={agentSearch}
                onChange={(e) => setAgentSearch(e.target.value)}
                placeholder="Cari nama agen, pemilik, kota, atau slug..."
                className="w-full pl-11 pr-4 py-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low/70 border-b border-outline-variant/20 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                  <th className="py-3.5 px-4">Agen & Wilayah</th>
                  <th className="py-3.5 px-4">Pemilik & Kontak</th>
                  <th className="py-3.5 px-4">Paket / Booking</th>
                  <th className="py-3.5 px-4">Verifikasi</th>
                  <th className="py-3.5 px-4">Status Aktif</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/20 text-sm">
                {filteredAgents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-10 text-center text-on-surface-variant"
                    >
                      Tidak ada mitra yang cocok dengan filter saat ini.
                    </td>
                  </tr>
                ) : (
                  filteredAgents.map((agent) => (
                    <tr
                      key={agent.id}
                      className="hover:bg-surface-container-low/50 transition-colors"
                    >
                      <td className="py-4 px-4">
                        <p className="font-bold text-on-surface">
                          {agent.businessName}
                        </p>
                        <p className="text-xs text-on-surface-variant">
                          {agent.city} • /{agent.slug}
                        </p>
                      </td>
                      <td className="py-4 px-4">
                        <p className="font-semibold text-on-surface">
                          {agent.ownerName}
                        </p>
                        <p className="text-xs text-on-surface-variant">
                          {agent.ownerPhone}
                        </p>
                      </td>
                      <td className="py-4 px-4 text-xs text-on-surface-variant">
                        <p className="font-semibold text-on-surface">
                          {agent.packageCount} Paket • {agent.totalBooking} Order
                        </p>
                        <p>GMV: {formatRupiah(agent.totalGmv)}</p>
                      </td>
                      <td className="py-4 px-4">
                        <ToggleSwitch
                          checked={agent.isVerified}
                          onChange={(next) =>
                            handleUpdateAgent(agent, { verified: next })
                          }
                          disabled={updatingAgentId === agent.id}
                          ariaLabel={`Toggle verifikasi ${agent.businessName}`}
                        />
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold ${
                            agent.isActive
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {agent.isActive ? "Aktif" : "Disuspend"}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedAgent(agent)}
                          className="px-3 py-1.5 rounded-lg border border-outline-variant/40 text-xs font-semibold hover:bg-surface-container cursor-pointer"
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: LEDGER & PAYOUT 2% */}
      {activeTab === "payout" && (
        <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-outline-variant/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-on-surface">
                Pengajuan Pencairan Dana Mitra (Escrow Ledger)
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Potongan komisi platform 2% dihitung otomatis dari jumlah
                pengajuan.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 bg-surface-container-low p-1 rounded-xl border border-outline-variant/20">
              {(["all", "REQUESTED", "TRANSFERRED", "REJECTED"] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPayoutFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      payoutFilter === st
                        ? "bg-primary text-on-primary"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    {st === "all" ? "Semua" : st}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low/70 border-b border-outline-variant/20 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                  <th className="py-3.5 px-4">Mitra Agen</th>
                  <th className="py-3.5 px-4">Rekening Tujuan</th>
                  <th className="py-3.5 px-4">Gross / Fee 2% / Net 98%</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Referensi Bank</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/20 text-sm">
                {filteredPayouts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-10 text-center text-on-surface-variant"
                    >
                      Belum ada data pengajuan payout pada filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredPayouts.map((p) => (
                    <tr key={p.id} className="hover:bg-surface-container-low/50">
                      <td className="py-4 px-4">
                        <p className="font-bold text-on-surface">
                          {p.agentName}
                        </p>
                        <p className="text-xs text-on-surface-variant">
                          Diajukan: {formatDateIndo(p.requestedAt)}
                        </p>
                      </td>
                      <td className="py-4 px-4 text-xs">
                        <p className="font-bold text-on-surface">
                          {p.bankName} - {p.bankAccountNumber}
                        </p>
                        <p className="text-on-surface-variant">
                          a.n. {p.bankAccountName}
                        </p>
                      </td>
                      <td className="py-4 px-4 text-xs">
                        <p className="text-on-surface-variant">
                          Gross: {formatRupiah(p.amount)}
                        </p>
                        <p className="text-amber-700">
                          Fee 2%: -{formatRupiah(p.platformFee)}
                        </p>
                        <p className="font-bold text-emerald-700">
                          Transfer: {formatRupiah(p.netPayout)}
                        </p>
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold ${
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
                      <td className="py-4 px-4 text-xs font-mono text-on-surface-variant">
                        {p.bankReferenceNumber || "-"}
                      </td>
                      <td className="py-4 px-4 text-right">
                        {p.status === "REQUESTED" || p.status === "APPROVED" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPayout(p);
                              setPayoutRefInput(`TRF-NBK-${Date.now()}`);
                              setPayoutNotesInput("");
                            }}
                            className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold hover:bg-primary-hover cursor-pointer"
                          >
                            Proses
                          </button>
                        ) : (
                          <span className="text-xs text-on-surface-variant">
                            Selesai
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: MANAJEMEN TRANSAKSI */}
      {activeTab === "transactions" && (
        <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-outline-variant/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-on-surface">
                Transaksi Lintas Mitra (Maks. 200 Terbaru)
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Gunakan kolom pencarian di atas untuk mencari kode booking atau
                nama pemesan.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 bg-surface-container-low p-1 rounded-xl border border-outline-variant/20">
              {(
                [
                  "all",
                  "WAITING_VERIFICATION",
                  "PAID_AFTER_EXPIRED",
                  "PAID",
                  "UNPAID",
                  "EXPIRED",
                  "CANCELLED",
                ] as const
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setTxStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    txStatusFilter === st
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {st === "all"
                    ? "Semua"
                    : st === "WAITING_VERIFICATION"
                      ? `Perlu Validasi (${data.metrics.pendingPaymentCount})`
                      : st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low/70 border-b border-outline-variant/20 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                  <th className="py-3.5 px-4">Kode Booking</th>
                  <th className="py-3.5 px-4">Mitra Agen</th>
                  <th className="py-3.5 px-4">Pemesan</th>
                  <th className="py-3.5 px-4">Nominal Transfer &amp; Fee 2%</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Validasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/20 text-sm">
                {filteredBookings.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-10 text-center text-on-surface-variant"
                    >
                      Tidak ada transaksi ditemukan.
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-surface-container-low/50">
                      <td className="py-4 px-4">
                        <p className="font-mono font-bold text-primary">
                          {b.bookingCode}
                        </p>
                        <p className="text-xs text-on-surface-variant">
                          {formatDateIndo(b.createdAt)} •{" "}
                          {b.isManualEntry ? "Manual" : b.paymentMethod || "Online"}
                        </p>
                      </td>
                      <td className="py-4 px-4 text-xs font-semibold text-on-surface">
                        {b.agentName}
                      </td>
                      <td className="py-4 px-4 text-xs">
                        <p className="font-semibold text-on-surface">
                          {b.customerName} ({b.paxCount} pax)
                        </p>
                        <p className="text-on-surface-variant">
                          {b.customerEmail}
                        </p>
                      </td>
                      <td className="py-4 px-4 text-xs">
                        <p className="font-bold text-on-surface">
                          {formatRupiah(b.payableAmount)}
                          {b.uniqueCode > 0 && (
                            <span className="ml-1.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              +{b.uniqueCode}
                            </span>
                          )}
                        </p>
                        <p className="text-on-surface-variant">
                          Tiket: {formatRupiah(b.totalAmount)} • Fee 2%:{" "}
                          {formatRupiah(b.platformFee)}
                        </p>
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                            b.paymentStatus === "PAID"
                              ? "bg-emerald-50 text-emerald-700"
                              : b.paymentStatus === "WAITING_VERIFICATION"
                                ? "bg-blue-50 text-primary border border-primary/20"
                                : b.paymentStatus === "UNPAID"
                                  ? "bg-amber-50 text-amber-700"
                                  : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {b.paymentStatus}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-right">
                        {b.paymentStatus === "PAID_AFTER_EXPIRED" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={verifyingBookingId === b.bookingCode}
                              onClick={() => handleResolveFlagged(b.bookingCode, "CONFIRM_MANUAL")}
                              className="px-2.5 py-1 rounded-lg bg-primary text-on-primary text-[11px] font-bold cursor-pointer"
                            >
                              Konfirmasi
                            </button>
                            <button
                              type="button"
                              disabled={verifyingBookingId === b.bookingCode}
                              onClick={() => handleResolveFlagged(b.bookingCode, "REFUND")}
                              className="px-2.5 py-1 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 text-[11px] font-bold cursor-pointer"
                            >
                              Refund
                            </button>
                          </div>
                        ) : b.paymentStatus === "WAITING_VERIFICATION" ||
                        b.paymentStatus === "UNPAID" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedBooking(b);
                              setVerifyReasonInput("");
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                              b.paymentStatus === "WAITING_VERIFICATION"
                                ? "bg-primary text-on-primary hover:bg-primary-hover"
                                : "border border-outline-variant/40 text-on-surface hover:bg-surface-container"
                            }`}
                          >
                            {b.paymentProofUrl ? "Periksa Bukti" : "Validasi"}
                          </button>
                        ) : (
                          <span className="text-xs text-on-surface-variant">
                            Selesai
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 5: AUDIT LOG & KEAMANAN */}
      {activeTab === "audit" && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-on-surface">
              Status Keamanan & Kepatuhan UU PDP
            </h2>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <span>Enkripsi NIK Penumpang (pgcrypto)</span>
                <span className="font-bold text-emerald-700">Aktif</span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <span>Row Level Security (Multi-Tenant)</span>
                <span className="font-bold text-emerald-700">Aktif</span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <span>RBAC Guard Route /admin & /api/admin</span>
                <span className="font-bold text-emerald-700">Terproteksi</span>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-on-surface">
              Ringkasan Aktivitas Payout Terbaru
            </h2>
            <div className="space-y-2.5 text-xs">
              {data.payouts.filter((p) => p.processedAt).length === 0 ? (
                <p className="text-on-surface-variant py-4">
                  Belum ada aktivitas approval payout yang tercatat.
                </p>
              ) : (
                data.payouts
                  .filter((p) => p.processedAt)
                  .slice(0, 6)
                  .map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20 flex items-center justify-between"
                    >
                      <div>
                        <p className="font-bold text-on-surface">
                          {p.agentName} ({p.status})
                        </p>
                        <p className="text-on-surface-variant">
                          {p.notes || p.bankReferenceNumber || "-"}
                        </p>
                      </div>
                      <span className="text-on-surface-variant">
                        {formatDateIndo(p.processedAt)}
                      </span>
                    </div>
                  ))
              )}
            </div>
          </div>
        </section>
      )}

      {/* TAB 6: PENGATURAN PLATFORM */}
      {activeTab === "settings" && (
        <PlatformSettingsPanel
          initialSettings={data.platformSettings}
          infrastructure={data.infrastructure}
          onSaved={(nextSettings) =>
            setData((prev) => ({
              ...prev,
              platformSettings: nextSettings,
              platformConfig: {
                ...prev.platformConfig,
                platformFeePercent: nextSettings.platformFeePercent,
                bookingTtlMinutes: nextSettings.bookingTtlMinutes,
                paymentProvider: nextSettings.paymentMode,
              },
            }))
          }
          onNotify={showToast}
        />
      )}

      {/* Modal Detail Mitra */}
      {selectedAgent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-surface-container-lowest p-6 shadow-xl border border-outline-variant/30 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-on-surface">
                  {selectedAgent.businessName}
                </h3>
                <p className="text-xs text-on-surface-variant">
                  /{selectedAgent.slug} • {selectedAgent.city}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAgent(null)}
                className="text-on-surface-variant hover:text-on-surface"
              >
                <MaterialIcon name="close" className="text-xl" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-surface-container-low p-4 rounded-xl border border-outline-variant/20">
              <div>
                <p className="text-on-surface-variant">Pemilik</p>
                <p className="font-bold text-on-surface">
                  {selectedAgent.ownerName}
                </p>
              </div>
              <div>
                <p className="text-on-surface-variant">WhatsApp</p>
                <p className="font-bold text-on-surface">
                  {selectedAgent.ownerPhone}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-on-surface-variant">Alamat Kantor</p>
                <p className="font-semibold text-on-surface">
                  {selectedAgent.officeAddress}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-on-surface-variant">Rekening Pencairan</p>
                <p className="font-bold text-on-surface">
                  {selectedAgent.bankName} {selectedAgent.bankAccountNumber} (a.n.{" "}
                  {selectedAgent.bankAccountName})
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={updatingAgentId === selectedAgent.id}
                onClick={() =>
                  handleUpdateAgent(selectedAgent, {
                    isActive: !selectedAgent.isActive,
                  })
                }
                className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  selectedAgent.isActive
                    ? "border-rose-300 text-rose-700 bg-rose-50 hover:bg-rose-100"
                    : "border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
                }`}
              >
                {selectedAgent.isActive ? "Suspend Agen" : "Aktifkan Agen"}
              </button>
              <button
                type="button"
                disabled={updatingAgentId === selectedAgent.id}
                onClick={() =>
                  handleUpdateAgent(selectedAgent, {
                    verified: !selectedAgent.isVerified,
                  })
                }
                className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-hover cursor-pointer"
              >
                {selectedAgent.isVerified
                  ? "Cabut Verifikasi"
                  : "Verifikasi Mitra"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Validasi Bukti Pembayaran */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-surface-container-lowest p-6 shadow-xl border border-outline-variant/30 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-on-surface">
                  Validasi Pembayaran {selectedBooking.bookingCode}
                </h3>
                <p className="text-xs text-on-surface-variant">
                  {selectedBooking.customerName} • {selectedBooking.agentName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="text-on-surface-variant hover:text-on-surface"
              >
                <MaterialIcon name="close" className="text-xl" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-surface-container-low p-4 rounded-xl border border-outline-variant/20">
              <div>
                <p className="text-on-surface-variant">Nominal Transfer Persis</p>
                <p className="text-base font-extrabold text-primary">
                  {formatRupiah(selectedBooking.payableAmount)}
                </p>
              </div>
              <div>
                <p className="text-on-surface-variant">Harga Tiket / Kode Unik</p>
                <p className="font-bold text-on-surface">
                  {formatRupiah(selectedBooking.totalAmount)} (+
                  {selectedBooking.uniqueCode})
                </p>
              </div>
            </div>

            {selectedBooking.paymentProofUrl ? (
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-on-surface">
                  Bukti Transfer Wisatawan
                </p>
                <a
                  href={selectedBooking.paymentProofUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-xl overflow-hidden border border-outline-variant/30 bg-surface-container-low"
                >
                  <img
                    src={selectedBooking.paymentProofUrl}
                    alt={`Bukti transfer ${selectedBooking.bookingCode}`}
                    className="max-h-72 w-full object-contain"
                  />
                </a>
              </div>
            ) : (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
                Wisatawan belum mengunggah foto bukti transfer. Anda tetap dapat menyetujui jika mutasi sudah terkonfirmasi di rekening platform.
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Catatan / Alasan Penolakan (Wajib jika meminta upload ulang atau membatalkan)
              </label>
              <input
                type="text"
                value={verifyReasonInput}
                onChange={(e) => setVerifyReasonInput(e.target.value)}
                placeholder="Contoh: Nominal transfer kurang Rp 147 atau foto bukti buram"
                className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={verifyingBookingId === selectedBooking.id}
                onClick={() => handleVerifyBookingPayment("reject_cancel")}
                className="px-3.5 py-2 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100 cursor-pointer disabled:opacity-50"
              >
                Tolak &amp; Batalkan
              </button>
              <button
                type="button"
                disabled={verifyingBookingId === selectedBooking.id}
                onClick={() => handleVerifyBookingPayment("request_reupload")}
                className="px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-xs font-bold hover:bg-amber-100 cursor-pointer disabled:opacity-50"
              >
                Minta Upload Ulang
              </button>
              <button
                type="button"
                disabled={verifyingBookingId === selectedBooking.id}
                onClick={() => handleVerifyBookingPayment("approve")}
                className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-hover cursor-pointer disabled:opacity-50"
              >
                {verifyingBookingId === selectedBooking.id
                  ? "Memproses..."
                  : "Setujui (PAID)"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Proses Payout */}
      {selectedPayout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface-container-lowest p-6 shadow-xl border border-outline-variant/30 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-on-surface">
                  Proses Payout Mitra
                </h3>
                <p className="text-xs text-on-surface-variant">
                  {selectedPayout.agentName} • Net Transfer{" "}
                  {formatRupiah(selectedPayout.netPayout)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPayout(null)}
                className="text-on-surface-variant hover:text-on-surface"
              >
                <MaterialIcon name="close" className="text-xl" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-on-surface mb-1">
                  Nomor Referensi Transfer Bank
                </label>
                <input
                  type="text"
                  value={payoutRefInput}
                  onChange={(e) => setPayoutRefInput(e.target.value)}
                  className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface"
                />
              </div>
              <div>
                <label className="block font-semibold text-on-surface mb-1">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={payoutNotesInput}
                  onChange={(e) => setPayoutNotesInput(e.target.value)}
                  placeholder="Catatan verifikasi atau alasan penolakan"
                  className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={processingPayoutId === selectedPayout.id}
                onClick={() => handleProcessPayout("reject")}
                className="px-4 py-2 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100 cursor-pointer"
              >
                Tolak
              </button>
              <button
                type="button"
                disabled={processingPayoutId === selectedPayout.id}
                onClick={() => handleProcessPayout("approve")}
                className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-hover cursor-pointer"
              >
                {processingPayoutId === selectedPayout.id
                  ? "Memproses..."
                  : "Setujui & Catat Transfer"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminConsoleClient({
  initialData,
}: {
  initialData: AdminDashboardPayload;
}) {
  return (
    <Suspense fallback={<div className="py-12 text-sm">Memuat konsol...</div>}>
      <AdminConsoleInner initialData={initialData} />
    </Suspense>
  );
}
