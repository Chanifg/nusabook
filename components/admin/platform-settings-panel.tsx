"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MaterialIcon } from "@/components/ui/icon";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import type {
  InfrastructureStatus,
  PaymentMode,
  PlatformBankAccountSetting,
  PlatformSettings,
} from "@/lib/platform/settings";

interface PlatformSettingsPanelProps {
  initialSettings: PlatformSettings;
  infrastructure: InfrastructureStatus;
  onSaved: (nextSettings: PlatformSettings) => void;
  onNotify: (message: string, type?: "success" | "error") => void;
}

type SettingsSection = "payment" | "business" | "governance" | "infrastructure";

export function PlatformSettingsPanel({
  initialSettings,
  infrastructure,
  onSaved,
  onNotify,
}: PlatformSettingsPanelProps) {
  const router = useRouter();
  const [activeSection, setActiveSection] =
    useState<SettingsSection>("payment");
  const [form, setForm] = useState<PlatformSettings>(initialSettings);
  const [saving, setSaving] = useState(false);
  const [uploadingQris, setUploadingQris] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleSignOut = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch (err) {
      console.error("Logout error:", err);
    } finally {
      router.push("/login");
      router.refresh();
    }
  };

  const handleBankChange = (
    idx: number,
    field: keyof PlatformBankAccountSetting,
    value: string | boolean
  ) => {
    setForm((prev) => ({
      ...prev,
      bankAccounts: prev.bankAccounts.map((b, i) =>
        i === idx ? { ...b, [field]: value } : b
      ),
    }));
  };

  const handleAddBank = () => {
    setForm((prev) => ({
      ...prev,
      bankAccounts: [
        ...prev.bankAccounts,
        {
          id: `bank-${Date.now()}`,
          bankName: "",
          accountNumber: "",
          accountName: prev.qrisMerchantName || "PT Nusabook Indonesia",
          isActive: true,
        },
      ],
    }));
  };

  const handleRemoveBank = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      bankAccounts: prev.bankAccounts.filter((_, i) => i !== idx),
    }));
  };

  const handleQrisUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingQris(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/settings/qris-upload", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal mengunggah gambar QRIS.");
      }

      const next = { ...form, qrisImageUrl: json.qrisImageUrl };
      setForm(next);
      onSaved(next);
      onNotify("Gambar QRIS platform berhasil diperbarui.");
    } catch (err: any) {
      onNotify(err?.message || "Gagal mengunggah gambar QRIS.", "error");
    } finally {
      setUploadingQris(false);
      e.target.value = "";
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal menyimpan pengaturan platform.");
      }

      setForm(json.settings);
      onSaved(json.settings);
      onNotify(json.message || "Pengaturan platform berhasil disimpan.");
    } catch (err: any) {
      onNotify(err?.message || "Gagal menyimpan pengaturan platform.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSaveSettings} className="space-y-6">
      {/* Sub-Section Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-container-lowest p-3 rounded-2xl border border-outline-variant/30 shadow-sm">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: "payment", label: "Pembayaran & Rekening", icon: "qr_code_2" },
              { key: "business", label: "Komisi & Escrow", icon: "percent" },
              { key: "governance", label: "Marketplace & Kontak", icon: "tune" },
              { key: "infrastructure", label: "Status Integrasi", icon: "dns" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveSection(tab.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeSection === tab.key
                  ? "bg-primary text-on-primary shadow-sm"
                  : "text-on-surface-variant hover:bg-surface-container"
              }`}
            >
              <MaterialIcon name={tab.icon} className="text-base" />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-on-primary text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-60"
        >
          <MaterialIcon
            name={saving ? "progress_activity" : "save"}
            className={`text-base ${saving ? "animate-spin" : ""}`}
          />
          <span>{saving ? "Menyimpan..." : "Simpan Pengaturan"}</span>
        </button>
      </div>

      {/* SECTION A: PEMBAYARAN & REKENING PLATFORM */}
      {activeSection === "payment" && (
        <div className="space-y-6">
          <section className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm space-y-5">
            <div>
              <h2 className="text-base font-bold text-on-surface">
                Mode Pembayaran &amp; Kode Unik
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Atur metode pembayaran aktif yang tampil di halaman tagihan wisatawan.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1.5">
                  Mode Pembayaran Aktif
                </label>
                <select
                  value={form.paymentMode}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      paymentMode: e.target.value as PaymentMode,
                    }))
                  }
                  className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2.5 text-sm text-on-surface"
                >
                  <option value="manual_transfer">
                    Manual Transfer (QRIS Statis &amp; Rekening + Validasi Admin)
                  </option>
                  <option value="tripay">
                    Payment Gateway Otomatis (Tripay)
                  </option>
                  <option value="mock">Simulator / Testing (Mock)</option>
                </select>
              </div>

              <div className="flex items-center justify-between p-4 rounded-xl bg-surface-container-low border border-outline-variant/20">
                <div>
                  <p className="text-xs font-bold text-on-surface">
                    Kode Unik 3 Digit (101-999)
                  </p>
                  <p className="text-[11px] text-on-surface-variant mt-0.5">
                    Memudahkan pencocokan mutasi saat nominal tiket sama.
                  </p>
                </div>
                <ToggleSwitch
                  checked={form.uniqueCodeEnabled}
                  onChange={(next) =>
                    setForm((prev) => ({ ...prev, uniqueCodeEnabled: next }))
                  }
                  ariaLabel="Toggle kode unik 3 digit"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">
                Teks Estimasi SLA &amp; Jam Operasional Verifikasi
              </label>
              <input
                type="text"
                value={form.verificationSlaText}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    verificationSlaText: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2.5 text-sm text-on-surface"
              />
            </div>
          </section>

          {/* QRIS Statis */}
          <section className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-on-surface">
              QRIS Statis Platform
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-4 flex flex-col items-center gap-3 p-4 rounded-xl bg-surface-container-low border border-outline-variant/20">
                <img
                  src={form.qrisImageUrl}
                  alt="QRIS Platform"
                  className="w-40 h-40 object-contain rounded-lg bg-white p-2 border border-outline-variant/20"
                />
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-xs font-bold cursor-pointer">
                  <MaterialIcon name="upload" className="text-sm" />
                  <span>{uploadingQris ? "Mengunggah..." : "Unggah Gambar QRIS"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleQrisUpload}
                    disabled={uploadingQris}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="md:col-span-8 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Nama Merchant QRIS
                  </label>
                  <input
                    type="text"
                    value={form.qrisMerchantName}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        qrisMerchantName: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    NMID QRIS
                  </label>
                  <input
                    type="text"
                    value={form.qrisNmid}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, qrisNmid: e.target.value }))
                    }
                    className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm font-mono text-on-surface"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    URL Gambar QRIS
                  </label>
                  <input
                    type="text"
                    value={form.qrisImageUrl}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        qrisImageUrl: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-xs font-mono text-on-surface"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Daftar Rekening Bank */}
          <section className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-on-surface">
                  Daftar Rekening Bank Platform (Escrow)
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Rekening tujuan transfer manual yang tampil pada halaman pembayaran wisatawan.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddBank}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-xs font-bold text-on-surface cursor-pointer"
              >
                <MaterialIcon name="add" className="text-sm" />
                Tambah Rekening
              </button>
            </div>

            <div className="space-y-3">
              {form.bankAccounts.map((bank, idx) => (
                <div
                  key={bank.id}
                  className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 rounded-xl bg-surface-container-low border border-outline-variant/20 items-center"
                >
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                      Bank
                    </label>
                    <input
                      type="text"
                      value={bank.bankName}
                      onChange={(e) =>
                        handleBankChange(idx, "bankName", e.target.value)
                      }
                      placeholder="BCA"
                      className="w-full rounded-lg border border-outline-variant/40 bg-surface px-3 py-1.5 text-xs text-on-surface"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                      Nomor Rekening
                    </label>
                    <input
                      type="text"
                      value={bank.accountNumber}
                      onChange={(e) =>
                        handleBankChange(idx, "accountNumber", e.target.value)
                      }
                      placeholder="8820192831"
                      className="w-full rounded-lg border border-outline-variant/40 bg-surface px-3 py-1.5 text-xs font-mono text-on-surface"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                      Atas Nama
                    </label>
                    <input
                      type="text"
                      value={bank.accountName}
                      onChange={(e) =>
                        handleBankChange(idx, "accountName", e.target.value)
                      }
                      placeholder="PT Nusabook Indonesia"
                      className="w-full rounded-lg border border-outline-variant/40 bg-surface px-3 py-1.5 text-xs text-on-surface"
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center justify-end gap-2 pt-4 md:pt-0">
                    <ToggleSwitch
                      checked={bank.isActive}
                      onChange={(next) => handleBankChange(idx, "isActive", next)}
                      ariaLabel={`Status rekening ${bank.bankName}`}
                    />
                    {form.bankAccounts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveBank(idx)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        aria-label="Hapus rekening"
                      >
                        <MaterialIcon name="delete" className="text-base" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* SECTION B: ATURAN BISNIS, KOMISI, & ESCROW */}
      {activeSection === "business" && (
        <section className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm space-y-5">
          <div>
            <h2 className="text-base font-bold text-on-surface">
              Aturan Bisnis, Komisi, &amp; Escrow
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Perubahan tarif komisi hanya berlaku untuk transaksi baru dan tidak mengubah transaksi yang sudah tercatat.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">
                Tarif Komisi Platform (%)
              </label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={30}
                value={form.platformFeePercent}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    platformFeePercent: Number(e.target.value),
                  }))
                }
                className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2.5 text-sm font-bold text-on-surface"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">
                Batas Waktu Bayar / TTL (Menit)
              </label>
              <input
                type="number"
                min={5}
                max={1440}
                value={form.bookingTtlMinutes}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    bookingTtlMinutes: Number(e.target.value),
                  }))
                }
                className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2.5 text-sm font-bold text-on-surface"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">
                Minimal Pencairan Payout (Rp)
              </label>
              <input
                type="number"
                min={0}
                step={5000}
                value={form.minPayoutAmount}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    minPayoutAmount: Number(e.target.value),
                  }))
                }
                className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2.5 text-sm font-bold text-on-surface"
              />
            </div>
          </div>
        </section>
      )}

      {/* SECTION C: TATA KELOLA MARKETPLACE & KONTAK */}
      {activeSection === "governance" && (
        <section className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm space-y-5">
          <h2 className="text-base font-bold text-on-surface">
            Tata Kelola Marketplace &amp; Kontak Operasional
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex items-center justify-between p-4 rounded-xl bg-surface-container-low border border-outline-variant/20">
              <div>
                <p className="text-xs font-bold text-on-surface">
                  Wajib Verifikasi Mitra Baru
                </p>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  Mitra baru harus disetujui Super Admin sebelum paket tampil publik.
                </p>
              </div>
              <ToggleSwitch
                checked={form.requireAgentVerification}
                onChange={(next) =>
                  setForm((prev) => ({
                    ...prev,
                    requireAgentVerification: next,
                  }))
                }
                ariaLabel="Toggle wajib verifikasi mitra"
              />
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-rose-50/60 border border-rose-200/70">
              <div>
                <p className="text-xs font-bold text-rose-900">
                  Mode Pemeliharaan (Maintenance)
                </p>
                <p className="text-[11px] text-rose-700 mt-0.5">
                  Menahan sementara pembuatan pesanan baru saat perawatan sistem.
                </p>
              </div>
              <ToggleSwitch
                checked={form.maintenanceMode}
                onChange={(next) =>
                  setForm((prev) => ({ ...prev, maintenanceMode: next }))
                }
                ariaLabel="Toggle mode pemeliharaan"
              />
            </div>
          </div>

          {form.maintenanceMode && (
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1.5">
                Pesan Pemeliharaan untuk Wisatawan
              </label>
              <input
                type="text"
                value={form.maintenanceMessage}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    maintenanceMessage: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2.5 text-sm text-on-surface"
              />
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-outline-variant/20">
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                WhatsApp CS Publik
              </label>
              <input
                type="text"
                value={form.supportWhatsapp}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    supportWhatsapp: e.target.value,
                  }))
                }
                placeholder="0812xxxxxxxx"
                className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Email CS Publik
              </label>
              <input
                type="email"
                value={form.supportEmail}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, supportEmail: e.target.value }))
                }
                placeholder="cs@nusabook.id"
                className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                WhatsApp Alert Super Admin (Bukti Transfer Masuk)
              </label>
              <input
                type="text"
                value={form.adminAlertWhatsapp}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    adminAlertWhatsapp: e.target.value,
                  }))
                }
                placeholder="0812xxxxxxxx"
                className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Email Alert Super Admin
              </label>
              <input
                type="email"
                value={form.adminAlertEmail}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    adminAlertEmail: e.target.value,
                  }))
                }
                placeholder="admin@nusabook.id"
                className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface"
              />
            </div>
          </div>
        </section>
      )}

      {/* SECTION D: STATUS INTEGRASI INFRASTRUKTUR (READ-ONLY) */}
      {activeSection === "infrastructure" && (
        <section className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm space-y-4">
          <div>
            <h2 className="text-base font-bold text-on-surface">
              Status Integrasi &amp; Kredensial Infrastruktur (Read-Only)
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              API Key dan secret disimpan aman di environment server dan tidak ditampilkan di browser.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
            {[
              {
                label: "Database Supabase (PostgreSQL)",
                ok: infrastructure.supabaseConnected,
                okText: "Terhubung",
                failText: "Belum Diatur",
              },
              {
                label: "Storage Bucket (payment-proofs & platform-assets)",
                ok: infrastructure.storageReady,
                okText: "Siap",
                failText: "Tidak Aktif",
              },
              {
                label: "Tripay Payment Gateway (API Key)",
                ok: infrastructure.tripayConfigured,
                okText: "Terkonfigurasi",
                failText: "Belum Diatur (.env)",
              },
              {
                label: "Fonnte WhatsApp Engine (Token)",
                ok: infrastructure.fonnteConfigured,
                okText: "Terkonfigurasi",
                failText: "Belum Diatur (.env)",
              },
              {
                label: "Enkripsi NIK UU PDP (pgcrypto)",
                ok: infrastructure.pdpEncryptionEnabled,
                okText: "Aktif",
                failText: "Nonaktif",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between p-4 rounded-xl bg-surface-container-low border border-outline-variant/20"
              >
                <span className="text-xs font-semibold text-on-surface">
                  {item.label}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                    item.ok
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {item.ok ? item.okText : item.failText}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      {/* Sesi Akun Super Admin */}
      <section className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-on-surface">
            Sesi Akun Super Admin
          </h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Akhiri sesi konsol Super Admin pada perangkat ini untuk keamanan akses.
          </p>
        </div>
        <button
          type="button"
          disabled={isLoggingOut}
          onClick={handleSignOut}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-60"
        >
          <MaterialIcon name="logout" className="text-base" />
          <span>{isLoggingOut ? "Keluar..." : "Keluar dari Console"}</span>
        </button>
      </section>
    </form>
  );
}
