"use client";

import React, { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { MaterialIcon } from "@/components/ui/icon";

export interface LiveScheduleOption {
  id: string;
  packageId: string;
  packageTitle: string;
  departureDate: string;
  pricePerPax: number;
  remainingQuota: number;
}

export interface ManualBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (bookingData?: any) => void;
  agentId?: string;
  schedules?: LiveScheduleOption[];
}

export function ManualBookingModal({
  isOpen,
  onClose,
  onSuccess,
  agentId: propAgentId,
  schedules: propSchedules,
}: ManualBookingModalProps) {
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER">("CASH");
  const [liveSchedules, setLiveSchedules] = useState<LiveScheduleOption[]>(propSchedules || []);
  const [resolvedAgentId, setResolvedAgentId] = useState<string | undefined>(propAgentId);
  const [selectedScheduleId, setSelectedScheduleId] = useState<string>(propSchedules?.[0]?.id || "");
  const [paxCount, setPaxCount] = useState<number>(1);
  const [loadingSchedules, setLoadingSchedules] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (propSchedules && propSchedules.length > 0) {
      setLiveSchedules(propSchedules);
      setSelectedScheduleId((prev) => prev || propSchedules[0].id);
      return;
    }

    let active = true;
    async function loadAgentSchedules() {
      setLoadingSchedules(true);
      setErrorMsg(null);
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;

        let targetAgentId = propAgentId;
        if (!targetAgentId) {
          const { data: agent } = await supabase
            .from("travel_agents")
            .select("id")
            .eq("owner_id", user.id)
            .maybeSingle();
          targetAgentId = agent?.id;
        }
        if (active && targetAgentId) setResolvedAgentId(targetAgentId);

        if (targetAgentId) {
          const today = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
          const { data: rows } = await (supabase.from("trip_schedules") as any)
            .select(
              "id, package_id, departure_date, price_per_pax, total_quota, reserved_quota, booked_quota, status, deleted_at, tour_packages!inner(id, title, agent_id, deleted_at)"
            )
            .eq("tour_packages.agent_id", targetAgentId)
            .eq("status", "OPEN")
            .is("deleted_at", null)
            .is("tour_packages.deleted_at", null)
            .gte("departure_date", today)
            .order("departure_date", { ascending: true });

          if (active && Array.isArray(rows)) {
            const mapped: LiveScheduleOption[] = rows
              .map((r: any) => ({
                id: r.id,
                packageId: r.package_id,
                packageTitle: r.tour_packages?.title || "Paket Wisata",
                departureDate: r.departure_date,
                pricePerPax: Number(r.price_per_pax || 0),
                remainingQuota: Math.max(
                  0,
                  Number(r.total_quota || 0) -
                    Number(r.reserved_quota || 0) -
                    Number(r.booked_quota || 0)
                ),
              }))
              .filter((s) => s.remainingQuota > 0);
            setLiveSchedules(mapped);
            if (mapped.length > 0) {
              setSelectedScheduleId((prev) => prev || mapped[0].id);
            }
          }
        }
      } catch {
        if (active) setErrorMsg("Gagal memuat daftar jadwal keberangkatan aktif.");
      } finally {
        if (active) setLoadingSchedules(false);
      }
    }

    loadAgentSchedules();
    return () => {
      active = false;
    };
  }, [isOpen, propAgentId, propSchedules]);

  if (!isOpen) return null;

  const selectedSchedule = liveSchedules.find((s) => s.id === selectedScheduleId);
  const maxPax = selectedSchedule ? Math.min(50, selectedSchedule.remainingQuota) : 50;
  const totalAmount = selectedSchedule ? selectedSchedule.pricePerPax * Math.max(1, paxCount) : 0;

  const isFormValid =
    customerName.trim() !== "" &&
    customerPhone.trim() !== "" &&
    Boolean(selectedSchedule) &&
    paxCount >= 1 &&
    paxCount <= maxPax;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid || isSubmitting || !selectedSchedule) return;

    setErrorMsg(null);
    setIsSubmitting(true);

    const payload = {
      agentId: resolvedAgentId,
      scheduleId: selectedSchedule.id,
      packageId: selectedSchedule.packageId,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim() || "manual@nusabook.id",
      paxCount,
      paymentMethod,
      totalAmount,
      is_manual_entry: true,
    };

    try {
      const response = await fetch("/api/bookings/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await response.json().catch(() => null);
      if (!response.ok || !json?.success) {
        setErrorMsg(json?.error || "Gagal menyimpan booking manual ke database.");
        setIsSubmitting(false);
        return;
      }

      setCustomerName("");
      setCustomerPhone("");
      setCustomerEmail("");
      setPaxCount(1);
      setIsSubmitting(false);

      if (onSuccess) {
        onSuccess(json.data);
      }
      onClose();
    } catch {
      setErrorMsg("Terjadi kesalahan koneksi saat mencatat pesanan walk-in.");
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-booking-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-blue-50 text-[#0D47A1] flex items-center justify-center shrink-0">
              <MaterialIcon name="receipt_long" className="text-2xl" />
            </span>
            <div>
              <h2 id="manual-booking-title" className="text-base sm:text-lg font-bold text-slate-800">
                Catat Pesanan Walk-in : Manual
              </h2>
              <p className="text-xs text-slate-500">
                Input reservasi langsung tamu tersinkronisasi atomik ke database
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
            aria-label="Tutup jendela modal"
          >
            <MaterialIcon name="close" className="text-xl" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Nama Pemesan <span className="text-[#F57C00]">*</span>
            </label>
            <div className="relative">
              <MaterialIcon
                name="person"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-lg pointer-events-none"
              />
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Nama lengkap pemesan"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D47A1]/20 focus:border-[#0D47A1] transition-all"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                No WhatsApp <span className="text-[#F57C00]">*</span>
              </label>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="085291043312"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0D47A1]/20 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Email (Opsional)
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="tamu@email.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0D47A1]/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Pilih Jadwal Keberangkatan Aktif <span className="text-[#F57C00]">*</span>
            </label>
            <div className="relative">
              <select
                value={selectedScheduleId}
                onChange={(e) => setSelectedScheduleId(e.target.value)}
                disabled={loadingSchedules || liveSchedules.length === 0}
                className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#0D47A1]/20 appearance-none cursor-pointer disabled:bg-slate-100"
              >
                {loadingSchedules ? (
                  <option value="">Memuat jadwal aktif dari database...</option>
                ) : liveSchedules.length === 0 ? (
                  <option value="">Tidak ada jadwal OPEN dengan kursi tersedia</option>
                ) : (
                  liveSchedules.map((sch) => (
                    <option key={sch.id} value={sch.id}>
                      {sch.packageTitle} | {sch.departureDate} (Sisa {sch.remainingQuota} kursi - Rp{" "}
                      {sch.pricePerPax.toLocaleString("id-ID")})
                    </option>
                  ))
                )}
              </select>
              <MaterialIcon
                name="expand_more"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none text-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Jumlah Pax (Peserta) <span className="text-[#F57C00]">*</span>
              </label>
              <input
                type="number"
                min={1}
                max={maxPax}
                required
                value={paxCount}
                onChange={(e) =>
                  setPaxCount(Math.max(1, Math.min(maxPax, parseInt(e.target.value) || 1)))
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0D47A1]/20 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Metode Bayar Walk-in
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as "CASH" | "TRANSFER")}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#0D47A1]/20"
              >
                <option value="CASH">Tunai / Cash di Tempat</option>
                <option value="TRANSFER">Transfer Langsung Mitra</option>
              </select>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-100 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-[#0D47A1] uppercase tracking-wider block">
                Total Tagihan Resmi
              </span>
              <span className="text-xs text-slate-500">
                {paxCount} pax x Rp {(selectedSchedule?.pricePerPax || 0).toLocaleString("id-ID")}
              </span>
            </div>
            <div className="text-right">
              <span className="text-lg font-bold text-[#0D47A1]">
                Rp {totalAmount.toLocaleString("id-ID")}
              </span>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            >
              Batal
            </button>

            <button
              type="submit"
              disabled={!isFormValid || isSubmitting}
              className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-xs ${
                !isFormValid || isSubmitting
                  ? "bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-200"
                  : "bg-[#0D47A1] hover:bg-[#0A3880] text-white cursor-pointer active:scale-[0.98]"
              }`}
            >
              {isSubmitting ? <span>Menyimpan...</span> : <span>Simpan Pesanan</span>}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ManualBookingModal;
