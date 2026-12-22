"use client";

import { useState, useMemo, useEffect } from "react";
import { MaterialIcon } from "@/components/ui/icon";
import { ToggleSwitch } from "@/components/ui/toggle-switch";

interface FlaggedBookingItem {
  bookingCode: string;
  scheduleId: string;
  customerName: string;
  customerEmail: string;
  customerWhatsapp: string;
  totalPax: number;
  totalAmount: number;
  paymentStatus: string;
  paymentReference: string;
  paidAt: string | null;
  expiredAt: string | null;
  tripTitle: string;
  agentName: string;
  remainingQuota: number | null;
}

interface AdminBookingItem {
  id: string;
  bookingCode: string;
  customerName: string;
  customerEmail: string;
  customerWhatsapp: string;
  totalPax: number;
  totalAmount: number;
  paymentStatus: string;
  paymentMethod: string;
  paymentReference: string;
  agentName: string;
  tripTitle: string;
  departureDate: string;
  passengerCount: number;
  ticketCode: string | null;
  createdAt: string;
}

interface AdminPayoutItem {
  id: string;
  agentName: string;
  agentCity: string;
  amount: number;
  platformDeduction: number;
  netTransferred: number;
  status: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  bankReferenceNumber: string | null;
  requestedAt: string;
}

interface PaymentLogItem {
  id: string;
  order_code: string | null;
  reference_id: string | null;
  event_type: string;
  provider: string | null;
  http_status: number | null;
  signature_valid: boolean | null;
  notes: string | null;
  created_at: string;
}

export interface TravelAgentItem {
  id: string;
  businessName: string;
  slug: string;
  ownerName: string;
  ownerPhone: string;
  city: string;
  province: string;
  joinedDate: string;
  isVerified: boolean;
  isActive: boolean;
  packageCount: number;
  totalBooking: number;
}

// Data agen travel dimuat langsung dari PostgreSQL via /api/admin/agents

export default function SuperAdminPage() {
  const [agents, setAgents] = useState<TravelAgentItem[]>([]);
  const [agentsLoading, setAgentsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "verified" | "unverified">("all");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Modal State untuk inspeksi detail dokumen legalitas agen
  const [selectedAgentDetail, setSelectedAgentDetail] = useState<TravelAgentItem | null>(null);

  // State antrean PAID_AFTER_EXPIRED
  const [flaggedBookings, setFlaggedBookings] = useState<FlaggedBookingItem[]>([]);
  const [flaggedLoading, setFlaggedLoading] = useState<boolean>(true);
  const [flaggedError, setFlaggedError] = useState<string | null>(null);
  const [resolvingCode, setResolvingCode] = useState<string | null>(null);

  // State manajemen pesanan seluruh status, payout, & audit log
  const [adminBookings, setAdminBookings] = useState<AdminBookingItem[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState<boolean>(true);
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("ALL");
  const [orderSearch, setOrderSearch] = useState<string>("");
  const [cancellingCode, setCancellingCode] = useState<string | null>(null);

  const [payouts, setPayouts] = useState<AdminPayoutItem[]>([]);
  const [payoutsLoading, setPayoutsLoading] = useState<boolean>(true);
  const [bankRefInputs, setBankRefInputs] = useState<Record<string, string>>({});
  const [approvingPayoutId, setApprovingPayoutId] = useState<string | null>(null);

  const [paymentLogs, setPaymentLogs] = useState<PaymentLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState<boolean>(true);

  const loadFlaggedBookings = async () => {
    setFlaggedLoading(true);
    setFlaggedError(null);
    try {
      const res = await fetch("/api/admin/bookings/flagged", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setFlaggedError(data?.error || "Sesi Super Admin diperlukan untuk memuat antrean refund.");
        setFlaggedBookings([]);
        return;
      }
      setFlaggedBookings(Array.isArray(data?.bookings) ? data.bookings : []);
    } catch {
      setFlaggedError("Gagal terhubung ke server untuk memuat antrean flagging.");
    } finally {
      setFlaggedLoading(false);
    }
  };

  const loadAgents = async () => {
    setAgentsLoading(true);
    try {
      const res = await fetch("/api/admin/agents", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.agents)) {
        setAgents(data.agents);
      }
    } catch {
      // Keep empty state on failure
    } finally {
      setAgentsLoading(false);
    }
  };

  const loadAdminBookings = async () => {
    setBookingsLoading(true);
    try {
      const res = await fetch("/api/admin/bookings", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.bookings)) {
        setAdminBookings(data.bookings);
      }
    } catch {
      // ignore
    } finally {
      setBookingsLoading(false);
    }
  };

  const loadPayouts = async () => {
    setPayoutsLoading(true);
    try {
      const res = await fetch("/api/admin/payouts", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.payouts)) {
        setPayouts(data.payouts);
      }
    } catch {
      // ignore
    } finally {
      setPayoutsLoading(false);
    }
  };

  const loadPaymentLogs = async () => {
    setLogsLoading(true);
    try {
      const res = await fetch("/api/admin/payment-logs", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.logs)) {
        setPaymentLogs(data.logs);
      }
    } catch {
      // ignore
    } finally {
      setLogsLoading(false);
    }
  };

  const handleSyncAll = async () => {
    showToast("Menyinkronkan seluruh data portal Super Admin...");
    await Promise.all([
      loadAgents(),
      loadFlaggedBookings(),
      loadAdminBookings(),
      loadPayouts(),
      loadPaymentLogs(),
    ]);
  };

  const handleAdminCancelOrder = async (bookingCode: string) => {
    if (!confirm(`Batalkan/refund pesanan ${bookingCode}? Kuota jadwal akan otomatis disesuaikan.`)) {
      return;
    }
    setCancellingCode(bookingCode);
    try {
      const res = await fetch(`/api/admin/bookings/${encodeURIComponent(bookingCode)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "ADMIN_MANUAL_CANCEL" }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(json?.error || "Gagal memproses pembatalan/refund pesanan.");
        return;
      }
      showToast(json?.message || `Pesanan ${bookingCode} berhasil diperbarui.`);
      await Promise.all([loadAdminBookings(), loadFlaggedBookings(), loadPaymentLogs()]);
    } catch {
      showToast("Terjadi gangguan koneksi saat membatalkan pesanan.");
    } finally {
      setCancellingCode(null);
    }
  };

  const handleApprovePayout = async (payoutId: string) => {
    const bankRefNumber = (bankRefInputs[payoutId] || "").trim();
    if (!bankRefNumber) {
      showToast("Masukkan nomor referensi transfer bank terlebih dahulu.");
      return;
    }
    setApprovingPayoutId(payoutId);
    try {
      const res = await fetch(`/api/admin/payouts/${encodeURIComponent(payoutId)}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bankRefNumber }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(json?.error || "Gagal menyetujui pencairan payout.");
        return;
      }
      showToast(json?.message || "Payout berhasil ditransfer.");
      await loadPayouts();
    } catch {
      showToast("Gagal menghubungi server payout admin.");
    } finally {
      setApprovingPayoutId(null);
    }
  };

  useEffect(() => {
    loadAgents();
    loadFlaggedBookings();
    loadAdminBookings();
    loadPayouts();
    loadPaymentLogs();
  }, []);

  const handleResolveFlagged = async (
    bookingCode: string,
    action: "REFUND" | "CONFIRM_MANUAL"
  ) => {
    setResolvingCode(bookingCode);
    try {
      const res = await fetch(`/api/admin/bookings/${encodeURIComponent(bookingCode)}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "Gagal memproses resolusi transaksi.");
        return;
      }
      setFlaggedBookings((prev) => prev.filter((item) => item.bookingCode !== bookingCode));
      showToast(data?.message || `Transaksi ${bookingCode} berhasil diproses.`);
    } catch {
      showToast("Terjadi gangguan koneksi saat memproses transaksi.");
    } finally {
      setResolvingCode(null);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // Format tanggal Indonesia
  const formatDateIndo = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } catch {
      return dateStr;
    }
  };

  // Handler toggle is_verified dengan efek visual dan sinkronisasi
  const handleToggleVerified = async (agent: TravelAgentItem, nextChecked: boolean) => {
    const previousState = agent.isVerified;
    setUpdatingId(agent.id);

    // Optimistic UI update
    setAgents((prev) =>
      prev.map((a) => (a.id === agent.id ? { ...a, isVerified: nextChecked } : a))
    );

    try {
      // Panggil endpoint verify Super Admin
      const res = await fetch(`/api/admin/agents/${agent.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verified: nextChecked }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        setAgents((prev) =>
          prev.map((a) => (a.id === agent.id ? { ...a, isVerified: previousState } : a))
        );
        showToast(errJson?.error || "Gagal memperbarui status verifikasi agen.");
        return;
      }

      showToast(
        nextChecked
          ? `Mitra "${agent.businessName}" resmi DIVERIFIKASI. Badge aktif.`
          : `Status verifikasi mitra "${agent.businessName}" DINONAKTIFKAN.`
      );
    } catch {
      setAgents((prev) =>
        prev.map((a) => (a.id === agent.id ? { ...a, isVerified: previousState } : a))
      );
      showToast("Gagal menghubungi server verifikasi admin.");
    } finally {
      setUpdatingId(null);
    }
  };

  // Statistik Ringkasan Agen
  const stats = useMemo(() => {
    const total = agents.length;
    const verified = agents.filter((a) => a.isVerified).length;
    const unverified = total - verified;
    const percentage = total > 0 ? Math.round((verified / total) * 100) : 0;
    return { total, verified, unverified, percentage };
  }, [agents]);

  const filteredAdminBookings = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return adminBookings.filter((b) => {
      if (orderStatusFilter !== "ALL" && b.paymentStatus !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        b.bookingCode.toLowerCase().includes(q) ||
        b.customerName.toLowerCase().includes(q) ||
        b.agentName.toLowerCase().includes(q) ||
        b.tripTitle.toLowerCase().includes(q)
      );
    });
  }, [adminBookings, orderStatusFilter, orderSearch]);

  // Filter pencarian dan status
  const filteredAgents = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return agents.filter((agent) => {
      // 1. Search Query
      if (q) {
        const matchName = agent.businessName.toLowerCase().includes(q);
        const matchOwner = agent.ownerName.toLowerCase().includes(q);
        const matchCity = agent.city.toLowerCase().includes(q);
        const matchProvince = agent.province.toLowerCase().includes(q);

        if (!matchName && !matchOwner && !matchCity && !matchProvince) {
          return false;
        }
      }

      // 2. Status Filter
      if (filterStatus === "verified" && !agent.isVerified) return false;
      if (filterStatus === "unverified" && agent.isVerified) return false;

      return true;
    });
  }, [agents, searchQuery, filterStatus]);

  return (
    <div className="space-y-8 pb-12 w-full">
      {/* Toast Notifikasi Feedback */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-5 py-3.5 rounded-xl shadow-2xl flex items-center gap-3 border border-slate-700 animate-in fade-in slide-in-from-bottom-4 duration-200">
          <MaterialIcon name="check_circle" className="text-xl text-emerald-400 shrink-0" />
          <span className="text-xs sm:text-sm font-medium">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="ml-2 text-slate-400 hover:text-white"
            aria-label="Tutup notifikasi"
          >
            <MaterialIcon name="close" className="text-lg" />
          </button>
        </div>
      )}

      {/* Modal Detail Dokumen Legalitas Agen */}
      {selectedAgentDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden border border-slate-200">
            <div className="p-5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0D47A1] flex items-center justify-center font-bold">
                  <MaterialIcon name="verified" className="text-xl" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm sm:text-base">
                    Audit Profil Agen Travel
                  </h3>
                  <p className="text-xs text-slate-500">
                    Otorisasi kepatuhan perizinan tour and travel
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAgentDetail(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200 transition-colors"
                aria-label="Tutup modal"
              >
                <MaterialIcon name="close" className="text-xl" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs sm:text-sm text-slate-600">
              <div className="p-3.5 bg-blue-50/50 rounded-xl border border-blue-100 flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-[#0D47A1] text-base">
                    {selectedAgentDetail.businessName}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedAgentDetail.city}, {selectedAgentDetail.province}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                    selectedAgentDetail.isVerified
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-orange-100 text-[#F57C00]"
                  }`}
                >
                  {selectedAgentDetail.isVerified ? "Terverifikasi" : "Belum Verifikasi"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <span className="text-slate-400 text-xs block">Penanggung Jawab:</span>
                  <span className="font-semibold text-slate-800 mt-0.5 block">
                    {selectedAgentDetail.ownerName}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-xs block">WhatsApp Resmi:</span>
                  <span className="font-mono text-slate-800 mt-0.5 block">
                    {selectedAgentDetail.ownerPhone}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-xs block">Tanggal Registrasi:</span>
                  <span className="font-semibold text-slate-800 mt-0.5 block">
                    {formatDateIndo(selectedAgentDetail.joinedDate)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-xs block">Jumlah Paket Aktif:</span>
                  <span className="font-semibold text-slate-800 mt-0.5 block">
                    {selectedAgentDetail.packageCount} Paket Wisata
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100">
                <span className="text-slate-400 text-xs block mb-1.5 font-bold uppercase tracking-wider">
                  Ubah Status Verifikasi:
                </span>
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-xs font-medium text-slate-700">
                    Beri Hak Publikasi Marketplace
                  </span>
                  <ToggleSwitch
                    checked={selectedAgentDetail.isVerified}
                    onChange={(checked) => {
                      handleToggleVerified(selectedAgentDetail, checked);
                      setSelectedAgentDetail((prev) => (prev ? { ...prev, isVerified: checked } : null));
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedAgentDetail(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-200 hover:bg-slate-300 text-slate-700 transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header Banner Portal Super Admin */}
      <section className="bg-white rounded-2xl p-6 sm:p-8 border border-slate-200/80 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 bg-[#0D47A1] text-white font-bold text-[11px] uppercase rounded-md tracking-wider">
                Super Admin Console
              </span>
              <span className="text-slate-300">•</span>
              <span className="text-xs text-slate-500 font-medium">Nusabook Multi-tenant Engine</span>
              <span className="text-slate-300">•</span>
              <div className="flex items-center gap-1.5 px-2.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200/60 rounded-md text-[11px] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Gate Verifikasi: Realtime Active</span>
              </div>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Manajemen &amp; Verifikasi Agen Travel
            </h1>

            <p className="text-xs sm:text-sm text-slate-600 max-w-3xl leading-relaxed">
              Kendali penuh otorisasi mitra agen tour &amp; travel di platform Nusabook. Agen yang
              terverifikasi (is_verified: true) dapat menerbitkan paket tur di marketplace dan
              menerima reservasi online.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleSyncAll}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <MaterialIcon name="refresh" className="text-base text-slate-500" />
              <span>Sinkronkan Data</span>
            </button>
          </div>
        </div>
      </section>

      {/* 3 KARTU RINGKASAN DI ATAS TABEL */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {/* Kartu 1: Total Agen */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Agen Terdaftar
            </span>
            <div className="text-3xl font-extrabold text-slate-900 mt-1">
              {stats.total} <span className="text-sm font-semibold text-slate-500">Mitra</span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">Ekosistem UMKM Pariwisata</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#0D47A1] flex items-center justify-center">
            <MaterialIcon name="storefront" className="text-2xl" />
          </div>
        </div>

        {/* Kartu 2: Agen Terverifikasi */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Agen Terverifikasi
            </span>
            <div className="text-3xl font-extrabold text-emerald-600 mt-1">
              {stats.verified} <span className="text-sm font-semibold text-emerald-700">Mitra</span>
            </div>
            <div className="flex items-center gap-1 mt-0.5 text-xs text-emerald-700 font-semibold">
              <MaterialIcon name="verified" className="text-sm" />
              <span>{stats.percentage}% telah memenuhi KYC</span>
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <MaterialIcon name="how_to_reg" className="text-2xl" />
          </div>
        </div>

        {/* Kartu 3: Agen Belum Terverifikasi */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Belum Terverifikasi
            </span>
            <div className="text-3xl font-extrabold text-[#F57C00] mt-1">
              {stats.unverified} <span className="text-sm font-semibold text-[#F57C00]">Mitra</span>
            </div>
            <p className="text-xs text-[#F57C00] font-medium mt-0.5">
              Menunggu aktivasi izin marketplace
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-orange-50 text-[#F57C00] flex items-center justify-center">
            <MaterialIcon name="pending_actions" className="text-2xl" />
          </div>
        </div>
      </section>

      {/* TABEL DAFTAR AGEN TRAVEL & KONTROL */}
      <section id="kyc" className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {/* Header Kontrol Tabel & Search */}
        <div className="p-5 border-b border-slate-100 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-800">
                Daftar Agen Travel &amp; Status Kemitraan
              </h2>
              <p className="text-xs text-slate-500">
                Gunakan toggle switch di kolom verifikasi untuk mengaktifkan atau menonaktifkan status izin agen secara instan.
              </p>
            </div>

            {/* Tab Filter: Semua, Terverifikasi, Belum Verifikasi */}
            <div className="inline-flex p-1 bg-slate-100/90 rounded-lg self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setFilterStatus("all")}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  filterStatus === "all"
                    ? "bg-[#0D47A1] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Semua ({stats.total})
              </button>

              <button
                type="button"
                onClick={() => setFilterStatus("verified")}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  filterStatus === "verified"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Terverifikasi ({stats.verified})
              </button>

              <button
                type="button"
                onClick={() => setFilterStatus("unverified")}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  filterStatus === "unverified"
                    ? "bg-[#F57C00] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Belum ({stats.unverified})
              </button>
            </div>
          </div>

          {/* Search Input */}
          <div className="relative w-full">
            <MaterialIcon
              name="search"
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-lg pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari berdasarkan nama agen, pemilik, atau wilayah kota..."
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-slate-50 text-slate-800 placeholder-slate-400 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D47A1]/20 focus:border-[#0D47A1] transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full"
                title="Hapus pencarian"
              >
                <MaterialIcon name="close" className="text-sm" />
              </button>
            )}
          </div>
        </div>

        {/* 1. TAMPILAN TABEL: Desktop & Tablet */}
        <div className="hidden md:block w-full overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-semibold text-xs uppercase tracking-wider">
                <th className="py-3 px-4 w-12 text-center">No</th>
                <th className="py-3 px-4 min-w-[220px]">Nama Agen &amp; Wilayah</th>
                <th className="py-3 px-4 min-w-[170px]">Pemilik &amp; Kontak</th>
                <th className="py-3 px-4 min-w-[130px]">Tanggal Daftar</th>
                <th className="py-3 px-4 min-w-[150px] text-center">Status Verifikasi</th>
                <th className="py-3 px-4 min-w-[140px] text-center">Toggle Verifikasi</th>
                <th className="py-3 px-4 text-center w-24">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {agentsLoading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500 text-sm">
                    Memuat daftar mitra agen dari database...
                  </td>
                </tr>
              ) : filteredAgents.length > 0 ? (
                filteredAgents.map((agent, index) => {
                  const isUpdating = updatingId === agent.id;
                  return (
                    <tr
                      key={agent.id}
                      className={`transition-colors duration-150 ${
                        agent.isVerified
                          ? "hover:bg-emerald-50/20"
                          : "hover:bg-slate-50/60"
                      }`}
                    >
                      {/* No */}
                      <td className="py-3.5 px-4 text-center font-mono text-xs font-semibold text-slate-400">
                        {String(index + 1).padStart(2, "0")}
                      </td>

                      {/* Nama Agen */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0D47A1] font-bold text-xs flex items-center justify-center shrink-0">
                            {agent.businessName.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-slate-800 leading-tight">
                              {agent.businessName}
                            </div>
                            <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                              <MaterialIcon name="place" className="text-xs text-slate-400" />
                              <span>{agent.city}, {agent.province}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Pemilik */}
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-800">
                          {agent.ownerName}
                        </div>
                        <div className="text-xs font-mono text-slate-500 mt-0.5">
                          {agent.ownerPhone}
                        </div>
                      </td>

                      {/* Tanggal Daftar */}
                      <td className="py-3.5 px-4 text-slate-600 text-xs font-medium">
                        {formatDateIndo(agent.joinedDate)}
                      </td>

                      {/* Badge Status Verifikasi */}
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold transition-all duration-200 ${
                            agent.isVerified
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-orange-50 text-[#F57C00] border border-orange-200"
                          }`}
                        >
                          <MaterialIcon
                            name={agent.isVerified ? "check_circle" : "hourglass_empty"}
                            className="text-xs"
                          />
                          <span>{agent.isVerified ? "Terverifikasi" : "Belum Verifikasi"}</span>
                        </span>
                      </td>

                      {/* Toggle Switch */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="inline-flex items-center justify-center">
                          <ToggleSwitch
                            checked={agent.isVerified}
                            disabled={isUpdating}
                            onChange={(nextChecked) =>
                              handleToggleVerified(agent, nextChecked)
                            }
                            ariaLabel={`Toggle status verifikasi ${agent.businessName}`}
                          />
                        </div>
                      </td>

                      {/* Aksi Detail */}
                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => setSelectedAgentDetail(agent)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
                          title="Lihat profil dan dokumen legalitas"
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="py-12 text-center">
                    <div className="flex flex-col items-center justify-center max-w-sm mx-auto p-4">
                      <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                        <MaterialIcon name="storefront" className="text-2xl" />
                      </div>
                      <p className="font-semibold text-slate-700 mb-1">
                        Mitra agen tidak ditemukan
                      </p>
                      <p className="text-xs text-slate-500 mb-4">
                        Coba sesuaikan kata kunci nama agen, nama pemilik, atau wilayah.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          setFilterStatus("all");
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-blue-50 text-[#0D47A1] text-xs font-semibold"
                      >
                        Reset Filter
                      </button>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* 2. TAMPILAN KARTU LIST: Layar Mobile (< 768px / 360px+) */}
        <div className="block md:hidden p-4 space-y-3">
          {filteredAgents.length > 0 ? (
            filteredAgents.map((agent, index) => {
              const isUpdating = updatingId === agent.id;
              return (
                <div
                  key={agent.id}
                  className={`p-4 rounded-xl border transition-all ${
                    agent.isVerified
                      ? "bg-emerald-50/15 border-emerald-200"
                      : "bg-white border-slate-200 shadow-xs"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-600 font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {index + 1}
                      </span>
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm leading-tight">
                          {agent.businessName}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                          <MaterialIcon name="place" className="text-xs text-slate-400" />
                          <span>{agent.city}, {agent.province}</span>
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        agent.isVerified
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-orange-100 text-[#F57C00]"
                      }`}
                    >
                      {agent.isVerified ? "Terverifikasi" : "Belum"}
                    </span>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Pemilik:</span>
                      <span className="font-semibold text-slate-800">{agent.ownerName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">WhatsApp:</span>
                      <span className="font-mono text-slate-800">{agent.ownerPhone}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Terdaftar:</span>
                      <span>{formatDateIndo(agent.joinedDate)}</span>
                    </div>
                  </div>

                  {/* Baris Toggle Switch di Mobile */}
                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">
                      Status Verifikasi:
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          agent.isVerified ? "text-emerald-700" : "text-slate-400"
                        }`}
                      >
                        {agent.isVerified ? "Aktif" : "Nonaktif"}
                      </span>
                      <ToggleSwitch
                        checked={agent.isVerified}
                        disabled={isUpdating}
                        onChange={(nextChecked) =>
                          handleToggleVerified(agent, nextChecked)
                        }
                      />
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="py-8 text-center bg-slate-50 rounded-xl">
              <MaterialIcon name="storefront" className="text-3xl text-slate-400 mb-2" />
              <p className="font-semibold text-slate-700 text-sm">Mitra agen tidak ditemukan</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setFilterStatus("all");
                }}
                className="mt-3 px-3 py-1 bg-blue-50 text-[#0D47A1] text-xs font-semibold rounded-lg"
              >
                Reset Filter
              </button>
            </div>
          )}
        </div>
      </section>

      {/* BAGIAN 3: Antrean Flagging Pembayaran Terlambat (PAID_AFTER_EXPIRED) */}
      <section className="bg-white rounded-2xl border border-amber-200 shadow-xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-amber-100 bg-amber-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-amber-800 text-xs font-bold uppercase tracking-wider mb-1">
              <MaterialIcon name="currency_exchange" className="text-base" />
              <span>Pengawasan Pembayaran QRIS</span>
            </div>
            <h2 className="font-bold text-slate-900 text-base sm:text-lg">
              Antrean Flagging PAID_AFTER_EXPIRED
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Transaksi yang terbayar setelah batas waktu 20 menit habis dan kuota telah dilepas. Tindak lanjuti dengan refund penuh atau konfirmasi manual apabila kursi masih tersedia.
            </p>
          </div>
          <button
            type="button"
            onClick={loadFlaggedBookings}
            disabled={flaggedLoading}
            className="min-h-[40px] self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 bg-white text-amber-900 text-xs font-bold hover:bg-amber-50 transition-colors cursor-pointer disabled:opacity-50"
          >
            <MaterialIcon name="refresh" className={`text-base ${flaggedLoading ? "animate-spin" : ""}`} />
            <span>Muat Ulang</span>
          </button>
        </div>

        <div className="p-5 sm:p-6">
          {flaggedLoading ? (
            <div className="py-8 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
              <MaterialIcon name="progress_activity" className="text-lg animate-spin text-primary" />
              <span>Memuat antrean transaksi PAID_AFTER_EXPIRED...</span>
            </div>
          ) : flaggedError ? (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
              <MaterialIcon name="lock" className="text-base text-slate-400 shrink-0" />
              <span>{flaggedError}</span>
            </div>
          ) : flaggedBookings.length === 0 ? (
            <div className="py-8 text-center bg-slate-50 rounded-xl border border-slate-100">
              <MaterialIcon name="verified_user" className="text-3xl text-emerald-500 mb-1" />
              <p className="font-semibold text-slate-700 text-sm">
                Tidak ada transaksi PAID_AFTER_EXPIRED yang menunggu penanganan
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Semua pembayaran QRIS masuk sesuai batas waktu reservasi.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {flaggedBookings.map((item) => {
                const isBusy = resolvingCode === item.bookingCode;
                return (
                  <div
                    key={item.bookingCode}
                    className="p-4 rounded-xl border border-amber-200 bg-amber-50/20 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-sm text-slate-900">
                          {item.bookingCode}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                          PAID_AFTER_EXPIRED
                        </span>
                        <span className="text-xs font-bold text-emerald-700">
                          Rp {item.totalAmount.toLocaleString("id-ID")}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 font-semibold">
                        {item.tripTitle} ({item.totalPax} Pax) - {item.agentName}
                      </p>
                      <p className="text-xs text-slate-500">
                        Pemesan: {item.customerName} ({item.customerWhatsapp}) | Ref: {item.paymentReference}
                        {item.remainingQuota !== null ? ` | Sisa kuota jadwal: ${item.remainingQuota} kursi` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleResolveFlagged(item.bookingCode, "CONFIRM_MANUAL")}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Konfirmasi Manual (PAID)
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleResolveFlagged(item.bookingCode, "REFUND")}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Tandai Refund Selesai
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* BAGIAN 4: Manajemen Seluruh Transaksi & Manifes Pesanan */}
      <section id="transactions" className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Manajemen Pesanan &amp; Filter Status
              </h2>
              <p className="text-xs text-slate-500">
                Pantau seluruh reservasi lintas mitra, status pembayaran QRIS/VA, jumlah peserta, serta aksi batal/refund.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {["ALL", "UNPAID", "PAID", "EXPIRED", "CANCELLED", "PAID_AFTER_EXPIRED", "REFUNDED"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOrderStatusFilter(st)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    orderStatusFilter === st
                      ? "bg-[#0D47A1] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <input
            type="text"
            value={orderSearch}
            onChange={(e) => setOrderSearch(e.target.value)}
            placeholder="Cari kode booking, nama pemesan, paket wisata, atau agen..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#0D47A1]"
          />
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[780px]">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Kode Booking</th>
                <th className="py-3 px-4">Pemesan &amp; Manifes</th>
                <th className="py-3 px-4">Paket &amp; Mitra</th>
                <th className="py-3 px-4">Nominal &amp; Metode</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Aksi Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bookingsLoading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Memuat daftar transaksi dari PostgreSQL...
                  </td>
                </tr>
              ) : filteredAdminBookings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Tidak ada transaksi sesuai filter status atau kata kunci.
                  </td>
                </tr>
              ) : (
                filteredAdminBookings.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4">
                      <span className="font-mono font-bold text-[#0D47A1] block">{b.bookingCode}</span>
                      {b.ticketCode && (
                        <span className="font-mono text-[10px] text-emerald-700">{b.ticketCode}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-800 block">{b.customerName}</span>
                      <span className="text-slate-500">{b.totalPax} Pax ({b.passengerCount} manifes)</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-slate-800 block">{b.tripTitle}</span>
                      <span className="text-slate-500">{b.agentName} • Berangkat {b.departureDate}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-900 block">
                        Rp {b.totalAmount.toLocaleString("id-ID")}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">{b.paymentMethod}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                        {b.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {["UNPAID", "PAID", "PAID_AFTER_EXPIRED"].includes(b.paymentStatus) ? (
                        <button
                          type="button"
                          disabled={cancellingCode === b.bookingCode}
                          onClick={() => handleAdminCancelOrder(b.bookingCode)}
                          className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] border border-rose-200 cursor-pointer disabled:opacity-50"
                        >
                          {cancellingCode === b.bookingCode
                            ? "Memproses..."
                            : b.paymentStatus === "PAID"
                              ? "Refund & Lepas Kuota"
                              : "Batalkan Pesanan"}
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">Final</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* BAGIAN 5: Ledger & Approval Pencairan Payout Mitra */}
      <section id="payout" className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-100">
          <h2 className="text-base sm:text-lg font-bold text-slate-900">
            Ledger &amp; Persetujuan Payout Mitra (Fee 2%)
          </h2>
          <p className="text-xs text-slate-500">
            Proses pencairan dana dari Escrow ke rekening mitra travel disertai input nomor referensi transfer bank.
          </p>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[760px]">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Mitra Agen</th>
                <th className="py-3 px-4">Nominal Bruto &amp; Net 98%</th>
                <th className="py-3 px-4">Rekening Tujuan</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Approval &amp; Ref Transfer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payoutsLoading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    Memuat pengajuan pencairan dana...
                  </td>
                </tr>
              ) : payouts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    Belum ada pengajuan pencairan dana mitra.
                  </td>
                </tr>
              ) : (
                payouts.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-900 block">{po.agentName}</span>
                      <span className="text-slate-500">{po.agentCity}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-900 block">
                        Rp {po.amount.toLocaleString("id-ID")}
                      </span>
                      <span className="text-[11px] text-emerald-700">
                        Net: Rp {po.netTransferred.toLocaleString("id-ID")}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-mono font-bold text-slate-800 block">
                        {po.bankName} {po.bankAccountNumber}
                      </span>
                      <span className="text-[11px] text-slate-500">{po.bankAccountHolder}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-800">
                        {po.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {po.status === "REQUESTED" || po.status === "APPROVED" ? (
                        <div className="inline-flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="No. Ref Transfer"
                            value={bankRefInputs[po.id] || ""}
                            onChange={(e) =>
                              setBankRefInputs((prev) => ({ ...prev, [po.id]: e.target.value }))
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono w-36"
                          />
                          <button
                            type="button"
                            disabled={approvingPayoutId === po.id}
                            onClick={() => handleApprovePayout(po.id)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                          >
                            {approvingPayoutId === po.id ? "Menyimpan..." : "Transfer Selesai"}
                          </button>
                        </div>
                      ) : (
                        <span className="font-mono text-[11px] text-slate-600">
                          {po.bankReferenceNumber || "-"}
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

      {/* BAGIAN 6: Audit Log Webhook & Pembayaran (payment_logs) */}
      <section id="audit" className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-100">
          <h2 className="text-base sm:text-lg font-bold text-slate-900">
            Audit Log Webhook &amp; Gateway Pembayaran
          </h2>
          <p className="text-xs text-slate-500">
            50 aktivitas terakhir dari tabel payment_logs untuk penelusuran komplain pembayaran.
          </p>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[760px]">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Waktu</th>
                <th className="py-3 px-4">Order / Ref</th>
                <th className="py-3 px-4">Event</th>
                <th className="py-3 px-4">HTTP / Signature</th>
                <th className="py-3 px-4">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logsLoading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Memuat log pembayaran...
                  </td>
                </tr>
              ) : paymentLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Belum ada catatan payment_logs.
                  </td>
                </tr>
              ) : (
                paymentLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                      {new Date(log.created_at).toLocaleString("id-ID")}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-mono font-bold text-slate-800 block">
                        {log.order_code || "-"}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {log.reference_id || "-"}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-[#0D47A1]">
                      {log.event_type} ({log.provider || "-"})
                    </td>
                    <td className="py-3 px-4 font-mono">
                      HTTP {log.http_status || "-"} •{" "}
                      {log.signature_valid === false
                        ? "Sig Invalid"
                        : log.signature_valid === true
                          ? "Sig Valid"
                          : "-"}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{log.notes || "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
