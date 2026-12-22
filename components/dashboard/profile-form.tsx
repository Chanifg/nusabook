"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MaterialIcon } from "@/components/ui/icon";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import type { TravelAgent, Profile } from "@/types/database.types";

interface ProfileFormProps {
  profile: Profile | null;
  agent: TravelAgent | null;
  userEmail?: string;
}

type ProfileTab = "identitas" | "branding" | "escrow" | "akun";

const REFUND_TEMPLATES = [
  {
    label: "Template Fleksibel (H-7)",
    text: "Pembatalan minimal 7 hari sebelum keberangkatan mendapat pengembalian dana 100%. Pembatalan 3 sampai 6 hari sebelum keberangkatan mendapat pengembalian 50%. Pembatalan kurang dari 3 hari tidak dapat direfund, namun peserta dapat mengganti nama peserta.",
  },
  {
    label: "Template Standar (H-3)",
    text: "Pembatalan minimal 3 hari sebelum keberangkatan mendapat pengembalian dana 75% atau dapat dijadwalkan ulang satu kali. Pembatalan kurang dari 3 hari atau tidak hadir di titik kumpul tidak mendapat pengembalian dana.",
  },
];

export function ProfileForm({ profile, agent, userEmail }: ProfileFormProps) {
  const router = useRouter();
  const supabase = createClient();
  const logoInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<ProfileTab>("identitas");

  // Profile (Owner)
  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [phoneNumber, setPhoneNumber] = useState(profile?.phone_number || "");

  // Agent Identity & Contacts
  const [businessName, setBusinessName] = useState(agent?.business_name || "");
  const [officeAddress, setOfficeAddress] = useState(agent?.office_address || "");
  const [city, setCity] = useState(agent?.city || "");
  const [whatsappNumber, setWhatsappNumber] = useState(agent?.whatsapp_number || "");
  const [instagramHandle, setInstagramHandle] = useState(agent?.instagram_handle || "");
  const [description, setDescription] = useState(agent?.description || "");

  // Branding & Storefront
  const [logoUrl, setLogoUrl] = useState(agent?.logo_url || "");
  const [bannerUrl, setBannerUrl] = useState(agent?.banner_url || "");
  const [isActive, setIsActive] = useState(agent?.is_active ?? true);
  const [uploadingKind, setUploadingKind] = useState<"logo" | "banner" | null>(null);
  const [copiedSlug, setCopiedSlug] = useState(false);

  // Bank & Refund Policy
  const [bankName, setBankName] = useState(agent?.bank_name || "BCA");
  const [bankAccountNumber, setBankAccountNumber] = useState(agent?.bank_account_number || "");
  const [bankAccountName, setBankAccountName] = useState(agent?.bank_account_name || "");
  const [cancellationPolicy, setCancellationPolicy] = useState(
    agent?.cancellation_policy || ""
  );

  // Password Change
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Global Form State
  const [isLoading, setIsLoading] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // KYC Readiness calculation
  const kycChecks = [
    { label: "Nama usaha", ok: businessName.trim().length > 0 },
    { label: "Deskripsi profil", ok: description.trim().length >= 10 },
    { label: "WhatsApp hotline", ok: whatsappNumber.trim().length >= 8 },
    { label: "Kota & alamat", ok: city.trim().length > 0 && officeAddress.trim().length > 0 },
    {
      label: "Rekening escrow",
      ok:
        bankName.trim().length > 0 &&
        bankAccountNumber.trim().length >= 5 &&
        bankAccountName.trim().length > 0,
    },
    { label: "Logo usaha", ok: logoUrl.trim().length > 0 },
  ];
  const kycCompletedCount = kycChecks.filter((item) => item.ok).length;
  const kycProgressPct = Math.round((kycCompletedCount / kycChecks.length) * 100);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.error("Logout error:", err);
    } finally {
      router.push("/login");
      router.refresh();
    }
  };

  const handleCopyStorefrontLink = async () => {
    if (!agent?.slug) return;
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/${agent.slug}`
        : `https://nusabook.id/${agent.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(true);
      setTimeout(() => setCopiedSlug(false), 2500);
    } catch {
      setErrorMessage("Gagal menyalin tautan storefront ke clipboard.");
    }
  };

  const handleUploadMedia = async (
    kind: "logo" | "banner",
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingKind(kind);
    setSuccessMessage(null);
    setErrorMessage(null);

    try {
      const formData = new FormData();
      formData.append("kind", kind);
      formData.append("file", file);

      const res = await fetch("/api/dashboard/profile/upload-media", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || "Gagal mengunggah gambar.");
      }

      if (kind === "logo") {
        setLogoUrl(json.url);
      } else {
        setBannerUrl(json.url);
      }
      setSuccessMessage(json.message || "Media berhasil diperbarui.");
      router.refresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal mengunggah media.";
      setErrorMessage(msg);
    } finally {
      setUploadingKind(null);
      e.target.value = "";
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSuccessMessage(null);
    setErrorMessage(null);

    if (!businessName.trim()) {
      setErrorMessage("Nama resmi usaha wajib diisi.");
      setActiveTab("identitas");
      return;
    }

    if (!whatsappNumber.trim()) {
      setErrorMessage("Nomor WhatsApp hotline wajib diisi.");
      setActiveTab("identitas");
      return;
    }

    if (bankAccountNumber.trim() && !/^[0-9\s-]+$/.test(bankAccountNumber.trim())) {
      setErrorMessage("Nomor rekening hanya boleh berisi angka.");
      setActiveTab("escrow");
      return;
    }

    setIsLoading(true);

    try {
      if (profile?.id) {
        const { error: pErr } = await supabase
          .from("profiles")
          .update({
            full_name: fullName.trim(),
            phone_number: phoneNumber.trim(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", profile.id);

        if (pErr) throw pErr;
      }

      if (agent?.id) {
        const { error: aErr } = await supabase
          .from("travel_agents")
          .update({
            business_name: businessName.trim(),
            office_address: officeAddress.trim(),
            city: city.trim(),
            whatsapp_number: whatsappNumber.trim(),
            instagram_handle: instagramHandle.trim() || null,
            bank_name: bankName.trim(),
            bank_account_number: bankAccountNumber.trim(),
            bank_account_name: bankAccountName.trim(),
            description: description.trim() || null,
            cancellation_policy: cancellationPolicy.trim() || null,
            logo_url: logoUrl.trim() || null,
            banner_url: bannerUrl.trim() || null,
            is_active: isActive,
            updated_at: new Date().toISOString(),
          })
          .eq("id", agent.id);

        if (aErr) throw aErr;
      }

      setSuccessMessage("Perubahan profil akun, storefront, dan rekening berhasil disimpan.");
      router.refresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan perubahan profil.";
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordSuccess(null);
    setPasswordError(null);

    if (newPassword.length < 8) {
      setPasswordError("Kata sandi baru minimal 8 karakter.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("Konfirmasi kata sandi tidak cocok.");
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) throw error;

      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Kata sandi akun berhasil diperbarui.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gagal memperbarui kata sandi.";
      setPasswordError(msg);
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const tabs: Array<{ key: ProfileTab; label: string; icon: string }> = [
    { key: "identitas", label: "1. Identitas & Kontak", icon: "domain" },
    { key: "branding", label: "2. Branding & Storefront", icon: "palette" },
    { key: "escrow", label: "3. Rekening & Kebijakan", icon: "account_balance" },
    { key: "akun", label: "4. Akun Pemilik & Keamanan", icon: "manage_accounts" },
  ];

  const isVerified = Boolean(agent?.is_verified);

  return (
    <div className="flex flex-col w-full gap-space-lg pb-16">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
        <div className="flex flex-col gap-space-xs">
          <div className="flex items-center gap-space-xs font-caption text-caption text-on-surface-variant">
            <span>Panel Mitra</span>
            <MaterialIcon name="chevron_right" className="text-xs" />
            <span className="text-primary font-body-semibold">Pengaturan Akun</span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight">
            Pengaturan Akun &amp; Profil Usaha
          </h1>
          <p className="font-body-regular text-body-regular text-on-surface-variant max-w-3xl">
            Kelola identitas usaha, tampilan storefront publik, rekening pencairan escrow, kebijakan
            pembatalan, serta keamanan akun pemilik.
          </p>
        </div>

        <div className="flex items-center gap-space-sm self-start lg:self-center flex-wrap">
          {agent?.slug && (
            <Link
              href={`/${agent.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-space-xs px-space-md py-space-sm rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface transition-all font-body-semibold text-body-semibold shadow-sm text-sm"
            >
              <MaterialIcon name="open_in_new" className="text-primary text-base" />
              <span>Buka Storefront</span>
            </Link>
          )}
          <button
            type="button"
            disabled={isLoading}
            onClick={() => handleSubmit()}
            className="inline-flex items-center gap-space-xs px-space-lg py-space-sm rounded-lg bg-secondary-container hover:bg-secondary text-on-primary transition-all font-body-semibold text-body-semibold shadow-md active:scale-95 text-sm disabled:opacity-50 cursor-pointer"
          >
            <MaterialIcon name="save" className="text-base" />
            <span>{isLoading ? "Menyimpan..." : "Simpan Perubahan"}</span>
          </button>
        </div>
      </div>

      {/* Dynamic Verification & KYC Readiness Banner */}
      <div
        className={`rounded-xl p-space-lg border shadow-sm ${
          isVerified
            ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
            : "bg-amber-50/80 border-amber-200 text-amber-950"
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-space-md">
          <div className="flex items-start sm:items-center gap-space-md">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                isVerified
                  ? "bg-emerald-600 text-white"
                  : "bg-amber-500 text-white"
              }`}
            >
              <MaterialIcon
                name={isVerified ? "verified" : "hourglass_top"}
                className="text-2xl"
              />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-title-md text-title-md font-bold">
                  {isVerified
                    ? "Mitra Terverifikasi Nusabook"
                    : "Menunggu Verifikasi Super Admin"}
                </span>
                {agent?.id && (
                  <span className="px-2 py-0.5 rounded-full bg-white/80 text-xs font-mono font-semibold border border-black/10">
                    ID: NSB-{agent.id.slice(0, 6).toUpperCase()}
                  </span>
                )}
                {userEmail && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/80 text-xs font-medium border border-black/10">
                    <MaterialIcon name="mail" className="text-xs" />
                    {userEmail}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm opacity-85 mt-0.5">
                {isVerified
                  ? "Akun usaha Anda telah disetujui dan etalase paket dapat tampil di marketplace publik."
                  : "Lengkapi identitas usaha, kontak, dan rekening pencairan untuk mempercepat proses verifikasi KYC."}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 min-w-[200px]">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Kelengkapan Profil</span>
              <span>{kycProgressPct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-black/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  isVerified ? "bg-emerald-600" : "bg-amber-600"
                }`}
                style={{ width: `${kycProgressPct}%` }}
              />
            </div>
            <span className="text-[11px] opacity-80">
              {kycCompletedCount} dari {kycChecks.length} data utama terisi
            </span>
          </div>
        </div>
      </div>

      {/* Tab Bar */}
      <div className="bg-surface-container-lowest rounded-xl p-space-xs shadow-sm overflow-x-auto border border-outline-variant/20">
        <div className="flex items-center min-w-max gap-space-xs" role="tablist">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-space-xs px-space-md py-space-sm rounded-lg font-body-semibold text-body-semibold transition-all text-sm cursor-pointer ${
                  active
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                }`}
              >
                <MaterialIcon name={tab.icon} className="text-base" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {successMessage && (
        <div className="p-4 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-2 text-sm">
          <MaterialIcon name="check_circle" className="text-xl text-emerald-600 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 rounded-xl bg-error-container text-on-error-container flex items-center gap-2 text-sm">
          <MaterialIcon name="error" className="text-xl shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
        {/* Left Column (8 cols): Active Tab Content */}
        <div className="lg:col-span-8 flex flex-col gap-space-lg">
          {/* TAB 1: IDENTITAS & KONTAK */}
          {activeTab === "identitas" && (
            <>
              <section className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm flex flex-col gap-space-md border border-outline-variant/20">
                <div className="flex items-center gap-space-xs border-b border-surface-container-low pb-space-xs">
                  <MaterialIcon name="badge" className="text-primary text-xl" />
                  <h2 className="font-title-md text-title-md text-on-surface font-bold">
                    Data Entitas Usaha
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                  <div className="flex flex-col gap-1.5 md:col-span-2">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Nama Resmi Usaha Tour &amp; Travel <span className="text-error">*</span>
                    </label>
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Contoh: Nusantara Jelajah Tour"
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary"
                      required
                    />
                  </div>

                  <div className="flex flex-col gap-1.5 md:col-span-2">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Deskripsi Profil Bisnis
                    </label>
                    <textarea
                      rows={4}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Ceritakan keunggulan layanan, wilayah operasional, dan pengalaman tim Anda..."
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary"
                    />
                    <span className="text-xs text-on-surface-variant">
                      Ditampilkan pada halaman storefront publik mitra Anda.
                    </span>
                  </div>
                </div>
              </section>

              <section className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm flex flex-col gap-space-md border border-outline-variant/20">
                <div className="flex items-center gap-space-xs border-b border-surface-container-low pb-space-xs">
                  <MaterialIcon name="contact_phone" className="text-primary text-xl" />
                  <h2 className="font-title-md text-title-md text-on-surface font-bold">
                    Kontak Resmi &amp; Alamat Operasional
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                  <div className="flex flex-col gap-1.5">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Nomor WhatsApp Hotline <span className="text-error">*</span>
                    </label>
                    <input
                      type="text"
                      value={whatsappNumber}
                      onChange={(e) => setWhatsappNumber(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary"
                      required
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Instagram Handle
                    </label>
                    <input
                      type="text"
                      value={instagramHandle}
                      onChange={(e) => setInstagramHandle(e.target.value)}
                      placeholder="@nama.travel"
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Kota Operasional
                    </label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Contoh: Malang, Jawa Timur"
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Alamat Kantor Fisik
                    </label>
                    <input
                      type="text"
                      value={officeAddress}
                      onChange={(e) => setOfficeAddress(e.target.value)}
                      placeholder="Jalan, nomor, kecamatan"
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>
              </section>
            </>
          )}

          {/* TAB 2: BRANDING & STOREFRONT */}
          {activeTab === "branding" && (
            <>
              <section className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm flex flex-col gap-space-md border border-outline-variant/20">
                <div className="flex items-center gap-space-xs border-b border-surface-container-low pb-space-xs">
                  <MaterialIcon name="image" className="text-primary text-xl" />
                  <h2 className="font-title-md text-title-md text-on-surface font-bold">
                    Logo Usaha &amp; Banner Storefront
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                  {/* Logo Upload */}
                  <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-on-surface">Logo Usaha (1:1)</span>
                      {logoUrl && (
                        <button
                          type="button"
                          onClick={() => setLogoUrl("")}
                          className="text-xs font-semibold text-error hover:underline cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="w-16 h-16 rounded-xl bg-primary text-on-primary flex items-center justify-center font-bold text-xl overflow-hidden shrink-0 border border-outline-variant/20">
                        {logoUrl ? (
                          <img
                            src={logoUrl}
                            alt="Logo usaha"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          (businessName || "NB").slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <input
                          ref={logoInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => handleUploadMedia("logo", e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploadingKind === "logo"}
                          onClick={() => logoInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/40 hover:bg-surface-container-high text-xs font-semibold text-on-surface cursor-pointer disabled:opacity-60"
                        >
                          <MaterialIcon name="upload" className="text-sm text-primary" />
                          <span>{uploadingKind === "logo" ? "Mengunggah..." : "Unggah Logo"}</span>
                        </button>
                        <span className="text-[11px] text-on-surface-variant">
                          JPG, PNG, atau WEBP maks 2 MB.
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Banner Upload */}
                  <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-on-surface">
                        Banner Storefront (16:9)
                      </span>
                      {bannerUrl && (
                        <button
                          type="button"
                          onClick={() => setBannerUrl("")}
                          className="text-xs font-semibold text-error hover:underline cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                    <div className="w-full h-24 rounded-lg bg-surface-container overflow-hidden flex items-center justify-center border border-outline-variant/20">
                      {bannerUrl ? (
                        <img
                          src={bannerUrl}
                          alt="Banner storefront"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-xs text-on-surface-variant">
                          Belum ada banner kustom
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <input
                        ref={bannerInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleUploadMedia("banner", e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingKind === "banner"}
                        onClick={() => bannerInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/40 hover:bg-surface-container-high text-xs font-semibold text-on-surface cursor-pointer disabled:opacity-60"
                      >
                        <MaterialIcon name="upload" className="text-sm text-primary" />
                        <span>
                          {uploadingKind === "banner" ? "Mengunggah..." : "Unggah Banner"}
                        </span>
                      </button>
                      <span className="text-[11px] text-on-surface-variant">Maks 2 MB</span>
                    </div>
                  </div>
                </div>
              </section>

              <section className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm flex flex-col gap-space-md border border-outline-variant/20">
                <div className="flex items-center gap-space-xs border-b border-surface-container-low pb-space-xs">
                  <MaterialIcon name="storefront" className="text-primary text-xl" />
                  <h2 className="font-title-md text-title-md text-on-surface font-bold">
                    Alamat &amp; Status Etalase Publik
                  </h2>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-surface-container-low border border-outline-variant/20">
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-semibold text-on-surface-variant">
                      Tautan Etalase Storefront Anda
                    </span>
                    <span className="font-mono text-sm font-bold text-primary truncate mt-0.5">
                      {agent?.slug ? `/${agent.slug}` : "Slug belum tersedia"}
                    </span>
                  </div>
                  {agent?.slug && (
                    <button
                      type="button"
                      onClick={handleCopyStorefrontLink}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant/40 hover:bg-surface-container-high text-xs font-semibold text-on-surface cursor-pointer shrink-0"
                    >
                      <MaterialIcon
                        name={copiedSlug ? "check" : "content_copy"}
                        className="text-sm text-primary"
                      />
                      <span>{copiedSlug ? "Tersalin" : "Salin Tautan"}</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-surface-container-low border border-outline-variant/20">
                  <div className="flex flex-col">
                    <span className="text-sm font-bold text-on-surface">
                      Status Operasional Etalase
                    </span>
                    <span className="text-xs text-on-surface-variant mt-0.5">
                      {isActive
                        ? "Etalase aktif dan siap menerima pemesanan setelah akun terverifikasi."
                        : "Etalase dinonaktifkan sementara (mode tutup operasional)."}
                    </span>
                  </div>
                  <ToggleSwitch
                    checked={isActive}
                    onChange={setIsActive}
                    ariaLabel="Toggle status operasional etalase"
                  />
                </div>
              </section>
            </>
          )}

          {/* TAB 3: REKENING & KEBIJAKAN REFUND */}
          {activeTab === "escrow" && (
            <>
              <section className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm flex flex-col gap-space-md border border-outline-variant/20">
                <div className="flex items-center gap-space-xs border-b border-surface-container-low pb-space-xs">
                  <MaterialIcon name="account_balance" className="text-primary text-xl" />
                  <h2 className="font-title-md text-title-md text-on-surface font-bold">
                    Rekening Bank Pencairan Escrow Vault
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                  <div className="flex flex-col gap-1.5">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Nama Bank
                    </label>
                    <select
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none cursor-pointer"
                    >
                      <option value="BCA">PT Bank Central Asia Tbk (BCA)</option>
                      <option value="Mandiri">PT Bank Mandiri (Persero) Tbk</option>
                      <option value="BRI">PT Bank Rakyat Indonesia (BRI)</option>
                      <option value="BNI">PT Bank Negara Indonesia (BNI)</option>
                      <option value="BSI">PT Bank Syariah Indonesia (BSI)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Nomor Rekening Bank
                    </label>
                    <input
                      type="text"
                      value={bankAccountNumber}
                      onChange={(e) => setBankAccountNumber(e.target.value)}
                      placeholder="Masukkan nomor rekening aktif"
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary font-mono"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5 md:col-span-2">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Atas Nama Pemilik Rekening
                    </label>
                    <input
                      type="text"
                      value={bankAccountName}
                      onChange={(e) => setBankAccountName(e.target.value)}
                      placeholder="Sesuai buku tabungan / rekening usaha"
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>

                <div className="p-space-sm rounded-lg bg-surface-container text-on-surface flex items-start gap-2 text-xs">
                  <MaterialIcon name="info" className="text-primary text-base shrink-0 mt-0.5" />
                  <span>
                    Pencairan dana bersih (98%) akan ditransfer ke rekening di atas setelah
                    pengajuan payout disetujui oleh Super Admin.
                  </span>
                </div>
              </section>

              <section className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm flex flex-col gap-space-md border border-outline-variant/20">
                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-surface-container-low pb-space-xs">
                  <div className="flex items-center gap-space-xs">
                    <MaterialIcon name="policy" className="text-primary text-xl" />
                    <h2 className="font-title-md text-title-md text-on-surface font-bold">
                      Kebijakan Pembatalan &amp; Refund
                    </h2>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {REFUND_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        onClick={() => setCancellationPolicy(tpl.text)}
                        className="px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container-high text-[11px] font-semibold text-primary border border-outline-variant/30 cursor-pointer"
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>

                <p className="font-caption text-caption text-on-surface-variant">
                  Kebijakan ini menjadi acuan default untuk transparansi pembatalan dan pengembalian
                  dana wisatawan sebelum melakukan pemesanan.
                </p>

                <div className="flex flex-col gap-1.5">
                  <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                    Aturan Pembatalan &amp; Syarat Pengembalian Dana
                  </label>
                  <textarea
                    rows={5}
                    value={cancellationPolicy}
                    onChange={(e) => setCancellationPolicy(e.target.value)}
                    placeholder="Contoh: Pembatalan 7 hari sebelum keberangkatan mendapat pengembalian 100%. Pembatalan kurang dari 3 hari tidak mendapat pengembalian dana."
                    className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary"
                  />
                  <span className="text-xs text-on-surface-variant">
                    Klik tombol Simpan Perubahan di kanan atas untuk menyimpan kebijakan ke database.
                  </span>
                </div>
              </section>
            </>
          )}

          {/* TAB 4: AKUN PEMILIK & KEAMANAN */}
          {activeTab === "akun" && (
            <>
              <section className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm flex flex-col gap-space-md border border-outline-variant/20">
                <div className="flex items-center gap-space-xs border-b border-surface-container-low pb-space-xs">
                  <MaterialIcon name="person" className="text-primary text-xl" />
                  <h2 className="font-title-md text-title-md text-on-surface font-bold">
                    Informasi Pemilik Akun
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                  <div className="flex flex-col gap-1.5 md:col-span-2">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Email
                    </label>
                    <input
                      type="email"
                      value={userEmail || ""}
                      readOnly
                      disabled
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container text-on-surface-variant font-body-regular text-sm border border-outline-variant/20 cursor-not-allowed"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Nama Lengkap Pemilik
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Nama pemilik akun"
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Nomor HP Pribadi
                    </label>
                    <input
                      type="text"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="08xxxxxxxxxx"
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>
              </section>

              <section className="bg-surface-container-lowest p-space-lg rounded-xl shadow-sm flex flex-col gap-space-md border border-outline-variant/20">
                <div className="flex items-center gap-space-xs border-b border-surface-container-low pb-space-xs">
                  <MaterialIcon name="lock_reset" className="text-primary text-xl" />
                  <h2 className="font-title-md text-title-md text-on-surface font-bold">
                    Ubah Kata Sandi
                  </h2>
                </div>

                {passwordSuccess && (
                  <div className="p-3 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-medium">
                    {passwordSuccess}
                  </div>
                )}
                {passwordError && (
                  <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs font-medium">
                    {passwordError}
                  </div>
                )}

                <form onSubmit={handlePasswordChange} className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                  <div className="flex flex-col gap-1.5">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Kata Sandi Baru
                    </label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      minLength={8}
                      placeholder="Minimal 8 karakter"
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary"
                      required
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="font-body-semibold text-body-semibold text-on-surface text-sm">
                      Konfirmasi Kata Sandi Baru
                    </label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      minLength={8}
                      placeholder="Ulangi kata sandi baru"
                      className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-low text-on-surface font-body-regular text-sm border border-outline-variant/30 outline-none focus:ring-1 focus:ring-primary"
                      required
                    />
                  </div>

                  <div className="md:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={isUpdatingPassword}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary hover:bg-primary-container text-on-primary text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <MaterialIcon name="key" className="text-sm" />
                      <span>
                        {isUpdatingPassword ? "Memperbarui..." : "Perbarui Kata Sandi"}
                      </span>
                    </button>
                  </div>
                </form>
              </section>
            </>
          )}
        </div>

        {/* Right Column (4 cols): Live Preview + KYC Checklist + Sesi Akun */}
        <div className="lg:col-span-4 flex flex-col gap-space-lg">
          {/* Card: Pratinjau Storefront Real-Time */}
          <section className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm border border-outline-variant/20 flex flex-col gap-space-sm">
            <span className="font-caption text-caption uppercase text-on-surface-variant font-bold tracking-wider">
              Pratinjau Storefront
            </span>

            <div className="rounded-xl bg-surface-container-low border border-outline-variant/20 overflow-hidden flex flex-col">
              {bannerUrl ? (
                <img
                  src={bannerUrl}
                  alt="Pratinjau banner"
                  className="w-full h-24 object-cover"
                />
              ) : (
                <div className="w-full h-16 bg-gradient-to-r from-primary/20 to-secondary-container/20" />
              )}

              <div className="p-4 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-primary text-on-primary flex items-center justify-center font-bold text-lg overflow-hidden shrink-0">
                    {logoUrl ? (
                      <img
                        src={logoUrl}
                        alt="Pratinjau logo"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      (businessName || "NB").slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-title-md font-bold text-on-surface truncate">
                      {businessName || "Nama Usaha"}
                    </span>
                    <span
                      className={`text-xs font-semibold flex items-center gap-1 ${
                        isVerified ? "text-emerald-700" : "text-amber-700"
                      }`}
                    >
                      <MaterialIcon
                        name={isVerified ? "verified" : "schedule"}
                        className="text-xs"
                      />
                      {isVerified ? "Mitra Terverifikasi" : "Menunggu Verifikasi"}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-on-surface-variant line-clamp-3 leading-relaxed">
                  {description || "Deskripsi usaha belum diisi."}
                </p>

                <div className="pt-2 border-t border-surface-container flex items-center justify-between text-xs gap-2">
                  <span className="text-on-surface-variant truncate">{city || "Kota belum diisi"}</span>
                  <span className="text-primary font-semibold font-mono truncate">
                    {agent?.slug ? `/${agent.slug}` : "-"}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Card: Checklist Kelengkapan KYC */}
          <section className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm border border-outline-variant/20 flex flex-col gap-2.5">
            <span className="font-caption text-caption uppercase text-on-surface-variant font-bold tracking-wider">
              Checklist Kelengkapan
            </span>
            <ul className="space-y-1.5 text-xs">
              {kycChecks.map((item) => (
                <li key={item.label} className="flex items-center gap-2">
                  <MaterialIcon
                    name={item.ok ? "check_circle" : "radio_button_unchecked"}
                    className={`text-base ${
                      item.ok ? "text-emerald-600" : "text-on-surface-variant/50"
                    }`}
                  />
                  <span className={item.ok ? "text-on-surface" : "text-on-surface-variant"}>
                    {item.label}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* Card: Sesi Akun */}
          <section className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm border border-outline-variant/20 flex flex-col gap-space-sm">
            <div className="flex items-center gap-2">
              <MaterialIcon name="account_circle" className="text-on-surface-variant text-xl" />
              <span className="font-title-md text-title-md text-on-surface font-bold">
                Sesi Akun
              </span>
            </div>
            <p className="text-caption text-caption text-on-surface-variant leading-relaxed">
              Masuk sebagai <strong className="text-on-surface">{userEmail || "Mitra"}</strong>.
              Keluar dari sesi ini jika Anda menggunakan perangkat bersama.
            </p>
            <button
              type="button"
              disabled={isLoggingOut}
              onClick={handleLogout}
              className="mt-1 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-error/30 bg-error-container/20 hover:bg-error-container/40 text-error text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              <MaterialIcon name="logout" className="text-base" />
              <span>{isLoggingOut ? "Keluar..." : "Keluar Akun"}</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
