"use client";

import { useState, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MaterialIcon } from "@/components/ui/icon";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import type {
  AdminActivityLogRecord,
  AdminAgentRecord,
  AdminBookingRecord,
  AdminDashboardPayload,
  AdminPayoutRecord,
  AdminUserRecord,
} from "@/lib/admin/auth";
import type { AdminTabKey } from "@/components/admin/admin-shell";

const VALID_TABS: AdminTabKey[] = [
  "overview",
  "activity",
  "accounts",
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
    | "PAID"
    | "UNPAID"
    | "EXPIRED"
    | "CANCELLED"
    | "PAID_AFTER_EXPIRED"
  >("all");
  const [resolvingCode, setResolvingCode] = useState<string | null>(null);
  const [proofModalBooking, setProofModalBooking] = useState<AdminBookingRecord | null>(null);
  const [proofActionMode, setProofActionMode] = useState<
    "view" | "confirm_approve" | "confirm_reject"
  >("view");
  const [proofRejectReason, setProofRejectReason] = useState("");
  const [proofReleaseQuota, setProofReleaseQuota] = useState(false);
  const [verifyingProofCode, setVerifyingProofCode] = useState<string | null>(null);
  const verifyingProofLockRef = useRef(false);

  // Super Admin Monitoring Aktivitas & Manajemen Akun (Strict Read-Only Inspector)
  const [activitySearch, setActivitySearch] = useState("");
  const [activityActionFilter, setActivityActionFilter] = useState<string>("ALL");
  const [accountSearch, setAccountSearch] = useState("");
  const [accountVerificationFilter, setAccountVerificationFilter] = useState<
    "all" | "PENDING" | "VERIFIED" | "REJECTED"
  >("all");
  const [selectedUserDetail, setSelectedUserDetail] = useState<{
    loading: boolean;
    error: string | null;
    user: any | null;
    bookings: any[];
    activityLogs: any[];
  } | null>(null);
  const [rejectTargetUser, setRejectTargetUser] = useState<AdminUserRecord | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState("");
  const [verifyingUserId, setVerifyingUserId] = useState<string | null>(null);

  const showToast = (
    message: string,
    type: "success" | "error" = "success"
  ) => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4500);
  };

  const handleSyncData = async (silent = false) => {
    setIsSyncing(true);
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal menyinkronkan data.");
      }
      setData(json.data);
      if (!silent) {
        showToast("Data platform berhasil disinkronkan dari Supabase.");
      }
    } catch (err: any) {
      if (!silent) {
        showToast(err?.message || "Gagal menyinkronkan data.", "error");
      }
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
    setResolvingCode(bookingCode);
    try {
      const res = await fetch(
        `/api/admin/bookings/${encodeURIComponent(bookingCode)}/resolve`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolution }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal memproses resolusi pesanan.");
      }
      const nextStatus = resolution === "CONFIRM_MANUAL" ? "PAID" : "REFUNDED";
      setData((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) =>
          b.bookingCode === bookingCode ? { ...b, paymentStatus: nextStatus } : b
        ),
      }));
      showToast(json.message || `Status ${bookingCode} diperbarui ke ${nextStatus}.`);
    } catch (err: any) {
      showToast(err?.message || "Gagal memproses resolusi pesanan.", "error");
    } finally {
      setResolvingCode(null);
    }
  };

  const handleVerifyBookingProof = async (
    booking: AdminBookingRecord,
    action: "approve" | "reject"
  ) => {
    if (verifyingProofLockRef.current) return;
    if (action === "reject" && !proofRejectReason.trim()) {
      showToast("Alasan penolakan wajib diisi.", "error");
      return;
    }

    verifyingProofLockRef.current = true;
    setVerifyingProofCode(booking.bookingCode);
    try {
      const res = await fetch(
        `/api/admin/bookings/${encodeURIComponent(booking.bookingCode)}/verify-payment`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            reason: proofRejectReason.trim() || undefined,
            releaseQuota: proofReleaseQuota,
          }),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal memproses verifikasi bukti bayar.");
      }

      const nextStatus = json.status || (action === "approve" ? "PAID" : "UNPAID");
      setData((prev) => {
        const nextBookings = prev.bookings.map((b) =>
          b.bookingCode === booking.bookingCode
            ? {
                ...b,
                paymentStatus: nextStatus,
                paymentRejectionReason:
                  action === "reject" ? proofRejectReason.trim() : null,
              }
            : b
        );
        return {
          ...prev,
          bookings: nextBookings,
          metrics: {
            ...prev.metrics,
            waitingVerificationCount: nextBookings.filter(
              (b) => b.paymentStatus === "WAITING_VERIFICATION"
            ).length,
          },
        };
      });

      showToast(json.message || "Verifikasi pembayaran berhasil diproses.");
      setProofModalBooking(null);
      setProofActionMode("view");
      setProofRejectReason("");
      setProofReleaseQuota(false);
      void handleSyncData(true);
    } catch (err: any) {
      showToast(err?.message || "Gagal memproses verifikasi bukti bayar.", "error");
    } finally {
      verifyingProofLockRef.current = false;
      setVerifyingProofCode(null);
    }
  };

  const handleInspectUserReadOnly = async (userId: string) => {
    setSelectedUserDetail({
      loading: true,
      error: null,
      user: null,
      bookings: [],
      activityLogs: [],
    });
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal memuat detail user.");
      }
      setSelectedUserDetail({
        loading: false,
        error: null,
        user: json.user,
        bookings: json.bookings || [],
        activityLogs: json.activityLogs || [],
      });
    } catch (err: any) {
      setSelectedUserDetail({
        loading: false,
        error: err?.message || "Gagal memuat detail user.",
        user: null,
        bookings: [],
        activityLogs: [],
      });
    }
  };

  const handleVerifyAccount = async (
    userId: string,
    action: "approve" | "reject",
    reason?: string
  ) => {
    setVerifyingUserId(userId);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal memperbarui verifikasi akun.");
      }
      const nextStatus = action === "approve" ? "VERIFIED" : "REJECTED";
      setData((prev) => {
        const nextUsers = (prev.users || []).map((u) =>
          u.id === userId
            ? {
                ...u,
                verificationStatus: nextStatus as "VERIFIED" | "REJECTED",
                verificationNotes: json.profile?.verification_notes || reason || null,
                verifiedAt: json.profile?.verified_at || null,
              }
            : u
        );
        return {
          ...prev,
          users: nextUsers,
          metrics: {
            ...prev.metrics,
            pendingUserVerificationCount: nextUsers.filter(
              (u) => u.verificationStatus === "PENDING"
            ).length,
          },
        };
      });
      showToast(json.message || "Status verifikasi akun diperbarui.");
      setRejectTargetUser(null);
      setRejectReasonInput("");
      void handleSyncData(true);
    } catch (err: any) {
      showToast(err?.message || "Gagal memperbarui verifikasi akun.", "error");
    } finally {
      setVerifyingUserId(null);
    }
  };

  const filteredActivityLogs: AdminActivityLogRecord[] = useMemo(() => {
    const query = (activitySearch || headerSearch).toLowerCase().trim();
    return (data.activityLogs || []).filter((log) => {
      if (activityActionFilter !== "ALL" && log.action !== activityActionFilter) {
        return false;
      }
      if (query) {
        const match =
          log.userName.toLowerCase().includes(query) ||
          log.userEmail.toLowerCase().includes(query) ||
          log.description.toLowerCase().includes(query) ||
          log.action.toLowerCase().includes(query);
        if (!match) return false;
      }
      return true;
    });
  }, [data.activityLogs, activitySearch, headerSearch, activityActionFilter]);

  const filteredUsers: AdminUserRecord[] = useMemo(() => {
    const query = (accountSearch || headerSearch).toLowerCase().trim();
    return (data.users || []).filter((u) => {
      if (accountVerificationFilter !== "all" && u.verificationStatus !== accountVerificationFilter) {
        return false;
      }
      if (query) {
        const match =
          u.fullName.toLowerCase().includes(query) ||
          u.email.toLowerCase().includes(query) ||
          u.role.toLowerCase().includes(query) ||
          u.phoneNumber.toLowerCase().includes(query);
        if (!match) return false;
      }
      return true;
    });
  }, [data.users, accountSearch, headerSearch, accountVerificationFilter]);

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
            {activeTab === "activity" && "Monitoring Aktivitas Semua Pengguna"}
            {activeTab === "accounts" && "Manajemen & Verifikasi Akun"}
            {activeTab === "kyc" && "Manajemen & Verifikasi Agen Travel"}
            {activeTab === "payout" && "Ledger & Persetujuan Payout 2%"}
            {activeTab === "transactions" && "Manajemen Transaksi Nasional"}
            {activeTab === "audit" && "Audit Log & Keamanan Platform"}
            {activeTab === "settings" && "Pengaturan Operasional Platform"}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            {activeTab === "overview" &&
              "Ringkasan performa GMV nasional, akumulasi komisi 2%, dan status mitra UMKM Nusabook."}
            {activeTab === "activity" &&
              "Pantau histori login, registrasi, booking, dan pembayaran QRIS lintas akun secara pasif (Read-Only)."}
            {activeTab === "accounts" &&
              "Verifikasi atau tolak status akun pengguna tanpa hak ubah sandi maupun ambil alih sesi."}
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
          onClick={() => handleSyncData(false)}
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

      {data.diagnostics && data.diagnostics.warnings.length > 0 && (
        <section className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <MaterialIcon name="warning" className="text-base text-amber-700" />
            Catatan Diagnostik Koneksi Database / Skema
          </p>
          <ul className="list-disc pl-5 space-y-0.5 text-amber-800">
            {data.diagnostics.warnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </section>
      )}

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

      {/* TAB EXTRA 1: MONITORING AKTIVITAS SEMUA USER (STRICT READ-ONLY) */}
      {activeTab === "activity" && (
        <div className="space-y-6">
          <section className="rounded-2xl bg-primary/5 border border-primary/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
                <MaterialIcon name="visibility" className="text-xl" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold text-on-surface">
                    Feed Aktivitas Pengguna (Nusabook)
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-primary text-on-primary text-[11px] font-bold">
                    Mode Pantau (Read-Only)
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Super Admin memantau histori login, registrasi, booking, QRIS, dan pembayaran secara pasif tanpa hak ubah data user atau ambil alih akun.
                </p>
              </div>
            </div>
          </section>

          <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-outline-variant/20 flex flex-col md:flex-row gap-3 md:items-center justify-between">
              <div className="relative flex-1">
                <MaterialIcon
                  name="search"
                  className="text-xl text-on-surface-variant/60 absolute left-3.5 top-1/2 -translate-y-1/2"
                />
                <input
                  type="text"
                  value={activitySearch}
                  onChange={(e) => setActivitySearch(e.target.value)}
                  placeholder="Filter nama user, email, kode booking, atau deskripsi..."
                  className="w-full pl-11 pr-4 py-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl text-sm text-on-surface focus:outline-none focus:border-primary"
                />
              </div>
              <select
                value={activityActionFilter}
                onChange={(e) => setActivityActionFilter(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold text-on-surface"
              >
                <option value="ALL">Semua Aksi</option>
                <option value="LOGIN">LOGIN</option>
                <option value="REGISTER">REGISTER</option>
                <option value="CREATE_BOOKING">CREATE_BOOKING</option>
                <option value="GENERATE_QRIS">GENERATE_QRIS</option>
                <option value="PAYMENT_PAID">PAYMENT_PAID</option>
                <option value="ACCOUNT_VERIFIED">ACCOUNT_VERIFIED</option>
                <option value="ACCOUNT_REJECTED">ACCOUNT_REJECTED</option>
              </select>
            </div>

            <div className="divide-y divide-outline-variant/20">
              {isSyncing ? (
                <div className="p-10 text-center text-sm text-on-surface-variant flex items-center justify-center gap-2">
                  <MaterialIcon name="progress_activity" className="text-lg animate-spin text-primary" />
                  <span>Memuat log aktivitas terbaru...</span>
                </div>
              ) : filteredActivityLogs.length === 0 ? (
                <div className="p-10 text-center text-sm text-on-surface-variant">
                  Belum ada log aktivitas yang cocok dengan filter saat ini.
                </div>
              ) : (
                filteredActivityLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-container-low/50 transition-colors"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-surface-container text-primary font-mono text-[11px] font-bold">
                          {log.action}
                        </span>
                        <span className="font-bold text-sm text-on-surface">
                          {log.userName}
                        </span>
                        {log.userEmail && log.userEmail !== "-" && (
                          <span className="text-xs text-on-surface-variant">
                            ({log.userEmail})
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-on-surface-variant">{log.description}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[11px] text-on-surface-variant font-mono">
                        {formatDateIndo(log.createdAt)}
                      </span>
                      {log.userId && (
                        <button
                          type="button"
                          onClick={() => handleInspectUserReadOnly(log.userId!)}
                          className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-primary hover:text-on-primary text-xs font-bold text-primary transition-colors cursor-pointer"
                        >
                          Lihat Detail User
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB EXTRA 2: MANAJEMEN & VERIFIKASI AKUN (TANPA AMBIL ALIH) */}
      {activeTab === "accounts" && (
        <section className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-outline-variant/20 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-bold text-on-surface">
                    Manajemen &amp; Verifikasi Akun Pengguna
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-[11px] font-bold">
                    Tanpa Impersonation
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Verifikasi atau tolak status akun pengguna. Tidak tersedia aksi login sebagai user atau edit booking.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 bg-surface-container-low p-1 rounded-xl border border-outline-variant/20">
                {(
                  [
                    { key: "all", label: `Semua (${(data.users || []).length})` },
                    { key: "PENDING", label: "Pending" },
                    { key: "VERIFIED", label: "Terverifikasi" },
                    { key: "REJECTED", label: "Ditolak" },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => setAccountVerificationFilter(st.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      accountVerificationFilter === st.key
                        ? "bg-primary text-on-primary"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    {st.label}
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
                value={accountSearch}
                onChange={(e) => setAccountSearch(e.target.value)}
                placeholder="Cari nama, email, role, atau nomor telepon..."
                className="w-full pl-11 pr-4 py-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low/70 border-b border-outline-variant/20 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                  <th className="py-3.5 px-4">Nama &amp; Email</th>
                  <th className="py-3.5 px-4">Role</th>
                  <th className="py-3.5 px-4">Booking / Mitra</th>
                  <th className="py-3.5 px-4">Status Verifikasi</th>
                  <th className="py-3.5 px-4">Tanggal Daftar</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/20 text-sm">
                {isSyncing ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-on-surface-variant">
                      <span className="inline-flex items-center gap-2">
                        <MaterialIcon name="progress_activity" className="text-lg animate-spin text-primary" />
                        Memuat daftar akun...
                      </span>
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-on-surface-variant">
                      Tidak ada akun yang cocok dengan pencarian atau filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const isSelfAccount = Boolean(data.currentUserId && u.id === data.currentUserId);
                    const isProtectedSuperAdmin =
                      isSelfAccount || u.role === "super_admin" || u.role === "superadmin";
                    return (
                    <tr key={u.id} className="hover:bg-surface-container-low/50">
                      <td className="py-4 px-4">
                        <p className="font-bold text-on-surface">{u.fullName}</p>
                        <p className="text-xs text-on-surface-variant">{u.email}</p>
                      </td>
                      <td className="py-4 px-4">
                        <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-xs font-mono font-bold text-on-surface">
                          {u.role}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-xs text-on-surface-variant">
                        <p className="font-semibold text-on-surface">
                          {u.bookingCount} Booking
                        </p>
                        {u.agentName && <p>Mitra: {u.agentName}</p>}
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                            u.verificationStatus === "VERIFIED"
                              ? "bg-emerald-50 text-emerald-700"
                              : u.verificationStatus === "REJECTED"
                                ? "bg-rose-50 text-rose-700"
                                : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {u.verificationStatus}
                        </span>
                        {u.verificationNotes && (
                          <p className="text-[11px] text-on-surface-variant mt-1 max-w-[200px] truncate">
                            {u.verificationNotes}
                          </p>
                        )}
                      </td>
                      <td className="py-4 px-4 text-xs text-on-surface-variant">
                        {formatDateIndo(u.createdAt)}
                      </td>
                      <td className="py-4 px-4 text-right text-xs">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleInspectUserReadOnly(u.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-bold cursor-pointer"
                          >
                            Lihat Aktivitas
                          </button>
                          {isProtectedSuperAdmin ? (
                            <span className="px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-[11px] font-semibold text-on-surface-variant">
                              {isSelfAccount ? "Akun Sendiri (Terlindungi)" : "Akun Terlindungi"}
                            </span>
                          ) : (
                            <>
                              {u.verificationStatus !== "VERIFIED" && (
                                <button
                                  type="button"
                                  disabled={verifyingUserId === u.id}
                                  onClick={() => handleVerifyAccount(u.id, "approve")}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                                >
                                  Verifikasi Akun
                                </button>
                              )}
                              {u.verificationStatus !== "REJECTED" && (
                                <button
                                  type="button"
                                  disabled={verifyingUserId === u.id}
                                  onClick={() => {
                                    setRejectTargetUser(u);
                                    setRejectReasonInput("");
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-rose-300 bg-rose-50 text-rose-700 font-bold hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                                >
                                  Tolak Verifikasi
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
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
                  "PAID",
                  "UNPAID",
                  "EXPIRED",
                  "CANCELLED",
                  "PAID_AFTER_EXPIRED",
                ] as const
              ).map((st) => {
                const waitingCount = data.bookings.filter(
                  (b) => b.paymentStatus === "WAITING_VERIFICATION"
                ).length;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setTxStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                      txStatusFilter === st
                        ? "bg-primary text-on-primary"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    <span>
                      {st === "all"
                        ? "Semua"
                        : st === "WAITING_VERIFICATION"
                          ? "Menunggu Verifikasi"
                          : st}
                    </span>
                    {st === "WAITING_VERIFICATION" && waitingCount > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                          txStatusFilter === st
                            ? "bg-white/25 text-white"
                            : "bg-sky-100 text-sky-800"
                        }`}
                      >
                        {waitingCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low/70 border-b border-outline-variant/20 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                  <th className="py-3.5 px-4">Kode Booking</th>
                  <th className="py-3.5 px-4">Mitra Agen</th>
                  <th className="py-3.5 px-4">Pemesan</th>
                  <th className="py-3.5 px-4">Nominal & Fee 2%</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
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
                          {b.isManualEntry ? "Manual" : "Online"}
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
                          {formatRupiah(b.totalAmount)}
                        </p>
                        <p className="text-on-surface-variant">
                          Fee 2%: {formatRupiah(b.platformFee)}
                        </p>
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                            b.paymentStatus === "PAID"
                              ? "bg-emerald-50 text-emerald-700"
                              : b.paymentStatus === "WAITING_VERIFICATION"
                                ? "bg-sky-50 text-sky-800 border border-sky-200"
                                : b.paymentStatus === "PAID_AFTER_EXPIRED"
                                  ? "bg-rose-50 text-rose-700 border border-rose-200"
                                  : b.paymentStatus === "UNPAID"
                                    ? "bg-amber-50 text-amber-700"
                                    : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {b.paymentStatus === "WAITING_VERIFICATION"
                            ? "Menunggu Verifikasi"
                            : b.paymentStatus}
                        </span>
                        {b.paymentProofUrl && (
                          <p className="text-[10px] text-primary font-semibold mt-1">
                            Bukti QRIS terlampir
                          </p>
                        )}
                      </td>
                      <td className="py-4 px-4 text-right text-xs">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {(b.paymentProofUrl || b.paymentStatus === "WAITING_VERIFICATION") && (
                            <button
                              type="button"
                              onClick={() => {
                                setProofModalBooking(b);
                                setProofActionMode("view");
                                setProofRejectReason("");
                                setProofReleaseQuota(false);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-primary text-on-primary font-bold hover:bg-primary-hover cursor-pointer"
                            >
                              Lihat Bukti Bayar
                            </button>
                          )}
                          {b.paymentStatus === "PAID_AFTER_EXPIRED" ? (
                            <>
                              <button
                                type="button"
                                disabled={resolvingCode === b.bookingCode}
                                onClick={() =>
                                  handleResolveFlagged(b.bookingCode, "CONFIRM_MANUAL")
                                }
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                              >
                                Konfirmasi Lunas
                              </button>
                              <button
                                type="button"
                                disabled={resolvingCode === b.bookingCode}
                                onClick={() =>
                                  handleResolveFlagged(b.bookingCode, "REFUND")
                                }
                                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                              >
                                Tandai Refund
                              </button>
                            </>
                          ) : (
                            !b.paymentProofUrl &&
                            b.paymentStatus !== "WAITING_VERIFICATION" && (
                              <span className="text-on-surface-variant">-</span>
                            )
                          )}
                        </div>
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
        <section className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm space-y-6">
          <h2 className="text-lg font-bold text-on-surface">
            Konfigurasi Operasional Platform
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20">
              <p className="text-xs font-bold text-on-surface-variant uppercase">
                Komisi Platform Default
              </p>
              <p className="text-xl font-extrabold text-primary mt-1">
                {data.platformConfig.platformFeePercent}% per transaksi sukses
              </p>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20">
              <p className="text-xs font-bold text-on-surface-variant uppercase">
                Batas Waktu Bayar (TTL Lock)
              </p>
              <p className="text-xl font-extrabold text-on-surface mt-1">
                {data.platformConfig.bookingTtlMinutes} menit
              </p>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20">
              <p className="text-xs font-bold text-on-surface-variant uppercase">
                Payment Gateway Driver
              </p>
              <p className="text-base font-bold text-on-surface mt-1 uppercase">
                {data.platformConfig.paymentProvider}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20">
              <p className="text-xs font-bold text-on-surface-variant uppercase">
                Notification Driver
              </p>
              <p className="text-base font-bold text-on-surface mt-1 uppercase">
                {data.platformConfig.notificationProvider}
              </p>
            </div>
          </div>
        </section>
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
      {/* Modal Inspeksi Detail User (STRICT READ-ONLY) */}
      {selectedUserDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-surface-container-lowest p-6 shadow-xl border border-outline-variant/30 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-outline-variant/20 pb-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-bold text-on-surface">
                    Inspeksi Aktivitas Pengguna
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-primary text-on-primary text-[11px] font-bold">
                    Mode Pantau (Read-Only)
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant mt-1">
                  Tampilan pasif tanpa akses edit, hapus, ubah sandi, atau ambil alih akun user.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserDetail(null)}
                className="text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <MaterialIcon name="close" className="text-xl" />
              </button>
            </div>

            {selectedUserDetail.loading ? (
              <div className="py-10 text-center text-sm text-on-surface-variant">
                Memuat detail aktivitas user...
              </div>
            ) : selectedUserDetail.error ? (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {selectedUserDetail.error}
              </div>
            ) : selectedUserDetail.user ? (
              <div className="space-y-5 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-surface-container-low p-4 rounded-xl border border-outline-variant/20">
                  <div>
                    <p className="text-on-surface-variant">Nama Lengkap</p>
                    <p className="font-bold text-on-surface">{selectedUserDetail.user.fullName}</p>
                  </div>
                  <div>
                    <p className="text-on-surface-variant">Email</p>
                    <p className="font-bold text-on-surface">{selectedUserDetail.user.email}</p>
                  </div>
                  <div>
                    <p className="text-on-surface-variant">Role &amp; Verifikasi</p>
                    <p className="font-bold text-on-surface">
                      {selectedUserDetail.user.role} • {selectedUserDetail.user.verificationStatus}
                    </p>
                  </div>
                  <div>
                    <p className="text-on-surface-variant">WhatsApp</p>
                    <p className="font-semibold text-on-surface">{selectedUserDetail.user.phoneNumber}</p>
                  </div>
                  <div>
                    <p className="text-on-surface-variant">Terdaftar Sejak</p>
                    <p className="font-semibold text-on-surface">
                      {formatDateIndo(selectedUserDetail.user.createdAt)}
                    </p>
                  </div>
                  {selectedUserDetail.user.agentProfile && (
                    <div>
                      <p className="text-on-surface-variant">Mitra Terkait</p>
                      <p className="font-bold text-primary">
                        {selectedUserDetail.user.agentProfile.business_name}
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="font-bold text-sm text-on-surface mb-2">
                    Riwayat Booking &amp; Status QRIS ({selectedUserDetail.bookings.length})
                  </h4>
                  {selectedUserDetail.bookings.length === 0 ? (
                    <p className="p-3 rounded-xl bg-surface-container-low text-on-surface-variant">
                      Belum ada riwayat booking untuk akun ini.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {selectedUserDetail.bookings.map((b) => (
                        <div
                          key={b.id}
                          className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20 flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-mono font-bold text-primary">{b.bookingCode}</p>
                            <p className="text-on-surface font-semibold">
                              {b.tripTitle} ({b.totalPax} pax)
                            </p>
                            <p className="text-on-surface-variant">
                              {b.paymentMethod} • {formatRupiah(b.totalAmount)}
                            </p>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-[11px] font-bold">
                            {b.paymentStatus}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="font-bold text-sm text-on-surface mb-2">
                    Jejak Aktivitas Terbaru ({selectedUserDetail.activityLogs.length})
                  </h4>
                  {selectedUserDetail.activityLogs.length === 0 ? (
                    <p className="p-3 rounded-xl bg-surface-container-low text-on-surface-variant">
                      Belum ada catatan aktivitas untuk akun ini.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {selectedUserDetail.activityLogs.map((l) => (
                        <div
                          key={l.id}
                          className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/20 flex items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-mono font-bold text-primary mr-2">{l.action}</span>
                            <span className="text-on-surface">{l.description}</span>
                          </div>
                          <span className="text-on-surface-variant shrink-0">
                            {formatDateIndo(l.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Modal Alasan Tolak Verifikasi Akun */}
      {rejectTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface-container-lowest p-6 shadow-xl border border-outline-variant/30 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-on-surface">
                  Tolak Verifikasi Akun
                </h3>
                <p className="text-xs text-on-surface-variant">
                  {rejectTargetUser.fullName} ({rejectTargetUser.email})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectTargetUser(null)}
                className="text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <MaterialIcon name="close" className="text-xl" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Alasan Penolakan *
              </label>
              <textarea
                rows={3}
                value={rejectReasonInput}
                onChange={(e) => setRejectReasonInput(e.target.value)}
                placeholder="Tuliskan alasan penolakan verifikasi akun..."
                className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTargetUser(null)}
                className="px-4 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={verifyingUserId === rejectTargetUser.id || !rejectReasonInput.trim()}
                onClick={() =>
                  handleVerifyAccount(
                    rejectTargetUser.id,
                    "reject",
                    rejectReasonInput.trim()
                  )
                }
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {verifyingUserId === rejectTargetUser.id ? "Menyimpan..." : "Konfirmasi Tolak"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Lihat Bukti Bayar & Verifikasi QRIS Statis */}
      {proofModalBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-surface-container-lowest p-6 shadow-2xl border border-outline-variant/30 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-outline-variant/20 pb-4">
              <div>
                <h3 className="text-lg font-bold text-on-surface">
                  Verifikasi Bukti Pembayaran QRIS
                </h3>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Order <span className="font-mono font-bold text-primary">{proofModalBooking.bookingCode}</span> • Merchant MBL760134*Gerai NA
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProofModalBooking(null)}
                className="text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <MaterialIcon name="close" className="text-xl" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-surface-container-low p-4 rounded-xl border border-outline-variant/20 text-xs">
              <div>
                <p className="text-on-surface-variant">Pemesan</p>
                <p className="font-bold text-on-surface">{proofModalBooking.customerName}</p>
                <p className="text-[11px] text-on-surface-variant">{proofModalBooking.customerEmail}</p>
              </div>
              <div>
                <p className="text-on-surface-variant">Paket Wisata</p>
                <p className="font-bold text-on-surface">{proofModalBooking.tripTitle}</p>
                <p className="text-[11px] text-on-surface-variant">{proofModalBooking.paxCount} Peserta</p>
              </div>
              <div>
                <p className="text-on-surface-variant">Nominal Tagihan</p>
                <p className="font-extrabold text-secondary text-sm">
                  {formatRupiah(proofModalBooking.totalAmount)}
                </p>
              </div>
              <div>
                <p className="text-on-surface-variant">Status Saat Ini</p>
                <span className="inline-block mt-0.5 px-2.5 py-0.5 rounded-full bg-surface-container text-[11px] font-bold">
                  {proofModalBooking.paymentStatus}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-outline-variant/30 bg-surface-container-low p-4 text-center space-y-2">
              {proofModalBooking.paymentProofUrl ? (
                (() => {
                  const adminProofSrc = proofModalBooking.paymentProofUrl.startsWith("/uploads/")
                    ? `/api/bookings/${encodeURIComponent(proofModalBooking.bookingCode)}/proof`
                    : proofModalBooking.paymentProofUrl;
                  return (
                <>
                  <img
                    src={adminProofSrc}
                    alt={`Bukti bayar ${proofModalBooking.bookingCode}`}
                    className="max-h-[420px] w-auto mx-auto rounded-lg object-contain border border-outline-variant/30 bg-white"
                  />
                  <div className="flex items-center justify-center gap-3 text-xs text-on-surface-variant">
                    {proofModalBooking.paymentProofUploadedAt && (
                      <span>Diunggah: {formatDateIndo(proofModalBooking.paymentProofUploadedAt)}</span>
                    )}
                    <a
                      href={adminProofSrc}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary font-bold hover:underline"
                    >
                      Buka Gambar Ukuran Asli
                    </a>
                  </div>
                </>
                  );
                })()
              ) : (
                <p className="py-8 text-xs text-on-surface-variant">
                  Belum ada file bukti pembayaran terlampir pada pesanan ini.
                </p>
              )}
            </div>

            {proofModalBooking.paymentRejectionReason && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                Alasan penolakan terakhir: <strong>{proofModalBooking.paymentRejectionReason}</strong>
              </div>
            )}

            {(proofModalBooking.paymentStatus === "WAITING_VERIFICATION" ||
              proofModalBooking.paymentStatus === "UNPAID") && (
              <div className="border-t border-outline-variant/20 pt-4 space-y-3">
                {proofActionMode === "view" && (
                  <div className="flex flex-wrap items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setProofActionMode("confirm_reject")}
                      className="px-4 py-2.5 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100 cursor-pointer"
                    >
                      Tolak Pembayaran (Reject)
                    </button>
                    <button
                      type="button"
                      onClick={() => setProofActionMode("confirm_approve")}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                    >
                      Setujui Pembayaran (Approve)
                    </button>
                  </div>
                )}

                {proofActionMode === "confirm_approve" && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-3 text-xs">
                    <p className="font-bold text-emerald-900">
                      Konfirmasi Persetujuan Pembayaran
                    </p>
                    <p className="text-emerald-800">
                      Apakah Anda yakin nominal <strong>{formatRupiah(proofModalBooking.totalAmount)}</strong> sudah masuk ke rekening QRIS MBL760134*Gerai NA? Status akan diubah menjadi <strong>PAID</strong>, kuota jadwal dikunci permanen, dan E-Tiket langsung diterbitkan.
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setProofActionMode("view")}
                        className="px-3 py-2 rounded-lg bg-white border border-outline-variant/40 font-bold cursor-pointer"
                      >
                        Kembali
                      </button>
                      <button
                        type="button"
                        disabled={verifyingProofCode === proofModalBooking.bookingCode}
                        onClick={() => handleVerifyBookingProof(proofModalBooking, "approve")}
                        className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        {verifyingProofCode === proofModalBooking.bookingCode
                          ? "Memproses..."
                          : "Ya, Setujui & Terbitkan E-Tiket"}
                      </button>
                    </div>
                  </div>
                )}

                {proofActionMode === "confirm_reject" && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 space-y-3 text-xs">
                    <p className="font-bold text-rose-900">
                      Tolak Bukti Pembayaran
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        "Nominal tidak sesuai tagihan",
                        "Bukti transfer buram / terpotong",
                        "Mutasi dana belum masuk ke rekening QRIS",
                      ].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setProofRejectReason(preset)}
                          className="px-2.5 py-1 rounded-full bg-white border border-rose-200 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      value={proofRejectReason}
                      onChange={(e) => setProofRejectReason(e.target.value)}
                      placeholder="Tuliskan alasan penolakan yang jelas untuk pelanggan..."
                      className="w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs text-on-surface"
                    />
                    <label className="flex items-center gap-2 text-rose-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={proofReleaseQuota}
                        onChange={(e) => setProofReleaseQuota(e.target.checked)}
                        className="rounded border-rose-300"
                      />
                      <span>
                        Batalkan pesanan &amp; lepaskan kuota kursi (biarkan tidak dicentang jika pelanggan boleh mengunggah ulang bukti baru sebelum kedaluwarsa)
                      </span>
                    </label>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setProofActionMode("view")}
                        className="px-3 py-2 rounded-lg bg-white border border-outline-variant/40 font-bold cursor-pointer"
                      >
                        Kembali
                      </button>
                      <button
                        type="button"
                        disabled={
                          verifyingProofCode === proofModalBooking.bookingCode ||
                          !proofRejectReason.trim()
                        }
                        onClick={() => handleVerifyBookingProof(proofModalBooking, "reject")}
                        className="px-4 py-2 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                      >
                        {verifyingProofCode === proofModalBooking.bookingCode
                          ? "Memproses..."
                          : "Konfirmasi Tolak Pembayaran"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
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
