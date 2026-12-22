"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { UserRole } from "@/types/database.types";
import { MaterialIcon } from "@/components/ui/icon";
import { saveCustomerSession } from "@/lib/customer-session";

export default function RegisterPage() {
  const router = useRouter();
  const supabase = createClient();

  const [accountType, setAccountType] = useState<"customer" | "agent_owner">("customer");
  const [redirectTarget, setRedirectTarget] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);

  // Section 1: Account Info (Shared by Customer & Agent)
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Section 2: Business Info (Agent Only)
  const [businessName, setBusinessName] = useState("");
  const [slug, setSlug] = useState("");
  const [isSlugManual, setIsSlugManual] = useState(false);
  const [slugChecking, setSlugChecking] = useState(false);
  const [isSlugAvailable, setIsSlugAvailable] = useState<boolean | null>(null);
  const [officeAddress, setOfficeAddress] = useState("");
  const [city, setCity] = useState("");
  const [businessWhatsapp, setBusinessWhatsapp] = useState("");
  const [bankName, setBankName] = useState("BCA");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankAccountName, setBankAccountName] = useState("");
  const [description, setDescription] = useState("");

  // Status
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isConfirmPending, setIsConfirmPending] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const roleParam = params.get("role");
      if (roleParam === "agent" || roleParam === "agent_owner") {
        setAccountType("agent_owner");
      } else if (roleParam === "customer") {
        setAccountType("customer");
      }
      const redirectParam = params.get("redirect");
      if (redirectParam && redirectParam.startsWith("/")) {
        setRedirectTarget(redirectParam);
      }
    }
  }, []);

  const generateSlug = (text: string) => {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/[\s-]+/g, "-");
  };

  useEffect(() => {
    if (!isSlugManual && businessName.trim()) {
      setSlug(generateSlug(businessName));
    }
  }, [businessName, isSlugManual]);

  useEffect(() => {
    if (accountType !== "agent_owner" || !slug.trim()) {
      setIsSlugAvailable(null);
      return;
    }

    const checkAvailability = async () => {
      setSlugChecking(true);
      try {
        const { data, error } = await supabase
          .from("travel_agents")
          .select("id")
          .eq("slug", slug.trim())
          .maybeSingle();

        if (error) {
          setIsSlugAvailable(true);
        } else {
          setIsSlugAvailable(!data);
        }
      } catch {
        setIsSlugAvailable(true);
      } finally {
        setSlugChecking(false);
      }
    };

    const timeout = setTimeout(checkAvailability, 400);
    return () => clearTimeout(timeout);
  }, [slug, accountType]);

  const validateStep1 = () => {
    setErrorMessage(null);
    if (!fullName.trim() || !email.trim() || !phoneNumber.trim() || !password || !confirmPassword) {
      setErrorMessage("Semua kolom informasi akun wajib diisi.");
      return false;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setErrorMessage("Format email tidak valid.");
      return false;
    }

    const phoneRegex = /^(\+62|62|0)[0-9]{8,15}$/;
    if (!phoneRegex.test(phoneNumber.trim().replace(/[-\s]/g, ""))) {
      setErrorMessage("Nomor WhatsApp tidak valid (contoh: 085291043312).");
      return false;
    }

    if (password.length < 6) {
      setErrorMessage("Kata sandi minimal 6 karakter.");
      return false;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Konfirmasi kata sandi tidak cocok.");
      return false;
    }

    return true;
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    // ALUR 1: Pendaftaran Pelanggan / Wisatawan (1 Langkah Langsung Aktif)
    if (accountType === "customer") {
      if (!validateStep1()) return;
      setIsLoading(true);

      try {
        const { data: authData, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password: password,
          options: {
            data: {
              full_name: fullName.trim(),
              phone_number: phoneNumber.trim(),
              role: "customer",
            },
          },
        });

        if (authError || !authData?.user) {
          setErrorMessage(
            authError?.message || "Gagal mendaftarkan akun pelanggan. Silakan periksa data Anda."
          );
          setIsLoading(false);
          return;
        }

        const customerId = authData.user.id;

        if (authData.session) {
          await supabase.from("profiles").insert({
            id: customerId,
            full_name: fullName.trim(),
            phone_number: phoneNumber.trim(),
            role: "customer" as UserRole,
          });
        }

        saveCustomerSession({
          id: customerId,
          fullName: fullName.trim(),
          email: email.trim(),
          phoneNumber: phoneNumber.trim(),
          role: "customer",
          city: "Indonesia",
          whatsappReminderEnabled: true,
        });

        fetch("/api/activity-log", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            action: "REGISTER",
            description: `Pendaftaran akun wisatawan ${fullName.trim()}`,
            metadata: { role: "customer" },
          }),
        }).catch(() => null);

        router.push(redirectTarget || "/account");
        router.refresh();
        return;
      } catch {
        setErrorMessage(
          "Terjadi gangguan koneksi saat mendaftarkan akun. Silakan coba kembali."
        );
        setIsLoading(false);
        return;
      }
    }

    // ALUR 2: Pendaftaran Mitra Agen Travel (2 Langkah)
    if (step === 1) {
      if (validateStep1()) {
        if (!businessWhatsapp) {
          setBusinessWhatsapp(phoneNumber);
        }
        if (!bankAccountName) {
          setBankAccountName(fullName);
        }
        setStep(2);
      }
      return;
    }

    if (
      !businessName.trim() ||
      !slug.trim() ||
      !officeAddress.trim() ||
      !city.trim() ||
      !businessWhatsapp.trim() ||
      !bankName.trim() ||
      !bankAccountNumber.trim() ||
      !bankAccountName.trim()
    ) {
      setErrorMessage("Semua kolom bertanda bintang (*) pada informasi bisnis wajib diisi.");
      return;
    }

    if (isSlugAvailable === false) {
      setErrorMessage("Slug URL storefront sudah digunakan oleh agen lain. Silakan pilih slug lain.");
      return;
    }

    setIsLoading(true);

    try {
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: email.trim(),
        password: password,
        options: {
          data: {
            full_name: fullName.trim(),
            phone_number: phoneNumber.trim(),
          },
        },
      });

      if (authError || !authData.user) {
        if (authError?.message.toLowerCase().includes("user already registered")) {
          setErrorMessage("Email ini sudah terdaftar. Silakan masuk ke akun Anda.");
        } else {
          setErrorMessage(authError?.message || "Pendaftaran akun gagal. Silakan coba lagi.");
        }
        setIsLoading(false);
        return;
      }

      if (!authData.session) {
        setIsLoading(false);
        setErrorMessage(null);
        setIsConfirmPending(true);
        return;
      }

      const userId = authData.user.id;

      const { error: profileError } = await supabase.from("profiles").insert({
        id: userId,
        full_name: fullName.trim(),
        phone_number: phoneNumber.trim(),
        role: "agent_owner" as UserRole,
      });

      if (profileError) {
        setErrorMessage("Gagal membuat profil pengguna. Silakan coba kembali atau hubungi bantuan.");
        setIsLoading(false);
        return;
      }

      const { error: agentError } = await supabase.from("travel_agents").insert({
        owner_id: userId,
        business_name: businessName.trim(),
        slug: slug.trim().toLowerCase(),
        office_address: officeAddress.trim(),
        city: city.trim(),
        whatsapp_number: businessWhatsapp.trim(),
        bank_name: bankName.trim(),
        bank_account_number: bankAccountNumber.trim(),
        bank_account_name: bankAccountName.trim(),
        description: description.trim() || null,
        is_verified: false,
        is_active: true,
      });

      if (agentError) {
        setErrorMessage("Akun pengguna berhasil dibuat, namun data agen travel belum tersimpan. Silakan login ke dashboard untuk melengkapi profil bisnis Anda.");
        setIsLoading(false);
        return;
      }

      fetch("/api/activity-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          action: "REGISTER",
          description: `Pendaftaran mitra agen ${businessName.trim()}`,
          metadata: { role: "agent_owner", slug: slug.trim().toLowerCase() },
        }),
      }).catch(() => null);

      router.push("/dashboard");
      router.refresh();
    } catch {
      setErrorMessage("Terjadi kesalahan sistem saat mendaftar. Silakan coba lagi.");
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface font-body-regular text-on-surface antialiased flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      {/* Brand Header */}
      <div className="sm:mx-auto sm:w-full sm:max-w-2xl text-center">
        <Link
          href="/"
          className="inline-flex items-center gap-3 px-4 py-2 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-sm hover:border-primary/40 transition-colors"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-on-primary shadow-sm font-bold text-base">
            N
          </div>
          <div className="flex flex-col text-left">
            <span className="text-lg font-bold tracking-tight text-primary">
              Nusabook
            </span>
            <span className="text-[10px] font-bold tracking-wide uppercase text-on-surface-variant">
              {accountType === "customer" ? "Akun Wisatawan" : "Backoffice Mitra"}
            </span>
          </div>
        </Link>

        <h2 className="mt-5 text-2xl sm:text-3xl font-extrabold text-on-surface tracking-tight">
          {accountType === "customer"
            ? "Daftar Akun Wisatawan NusaBook"
            : "Pendaftaran Agen Tour & Travel Baru"}
        </h2>
        <p className="mt-1.5 text-sm text-on-surface-variant">
          {accountType === "customer"
            ? "Simpan E-Tiket otomatis, kelola daftar penumpang keluarga, dan nikmati checkout cepat 1-klik."
            : "Langkah mudah mendigitalkan operasional dan storefront wisata Anda dalam 2 tahap."}
        </p>

        {/* Role Switcher */}
        <div className="mt-6 max-w-md mx-auto grid grid-cols-2 gap-1.5 p-1.5 rounded-xl bg-surface-container">
          <button
            type="button"
            onClick={() => {
              setAccountType("customer");
              setStep(1);
              setErrorMessage(null);
            }}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              accountType === "customer"
                ? "bg-primary text-on-primary shadow-sm"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <MaterialIcon name="person" className="text-base" />
            <span>Wisatawan (Pelanggan)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAccountType("agent_owner");
              setStep(1);
              setErrorMessage(null);
            }}
            className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              accountType === "agent_owner"
                ? "bg-primary text-on-primary shadow-sm"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <MaterialIcon name="storefront" className="text-base" />
            <span>Mitra Agen Travel</span>
          </button>
        </div>

        {/* Step Indicator (Only for Agent 2-Step Registration) */}
        {accountType === "agent_owner" && (
          <div className="mt-6 flex items-center justify-center gap-3">
            <div
              className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                step === 1
                  ? "bg-primary text-on-primary shadow-sm"
                  : "bg-emerald-50 text-emerald-800 border border-emerald-200"
              }`}
            >
              <span>1. Informasi Akun</span>
              {step === 2 && <MaterialIcon name="check_circle" className="text-xs" />}
            </div>
            <div className="h-0.5 w-8 bg-outline-variant/30" />
            <div
              className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                step === 2
                  ? "bg-primary text-on-primary shadow-sm"
                  : "bg-surface-container-high text-on-surface-variant"
              }`}
            >
              <span>2. Informasi Bisnis</span>
            </div>
          </div>
        )}
      </div>

      {/* Form Container */}
      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-2xl">
        <div className="bg-surface-container-lowest py-8 px-6 shadow-sm border border-outline-variant/30 rounded-2xl sm:px-10">
          {isConfirmPending ? (
            <div className="text-center py-6 space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200">
                <MaterialIcon name="check_circle" className="text-3xl" />
              </div>
              <h3 className="text-xl font-bold text-on-surface">
                Pendaftaran Berhasil!
              </h3>
              <p className="text-sm text-on-surface-variant max-w-md mx-auto leading-relaxed">
                Tautan konfirmasi telah dikirim ke alamat email{" "}
                <span className="font-semibold text-on-surface">{email}</span>. Silakan buka kotak masuk email Anda dan klik tautan untuk mengaktifkan akun.
              </p>
              <div className="pt-4">
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-2.5 text-sm font-semibold text-on-primary shadow-sm hover:bg-primary-hover transition"
                >
                  <span>Buka Halaman Masuk</span>
                  <MaterialIcon name="arrow_forward" className="text-base" />
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Error Banner */}
              {errorMessage && (
                <div className="mb-6 rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800 flex items-start gap-3">
                  <MaterialIcon name="error" className="text-xl text-rose-600 shrink-0 mt-0.5" />
                  <div className="flex-1 font-medium">{errorMessage}</div>
                </div>
              )}

              <form onSubmit={handleRegister} className="space-y-6">
                {/* STEP 1: Account Info */}
                {step === 1 && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1">
                        {accountType === "customer"
                          ? "Nama Lengkap Sesuai KTP *"
                          : "Nama Lengkap Pemilik *"}
                      </label>
                      <div className="relative rounded-xl shadow-sm">
                        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-on-surface-variant/60">
                          <MaterialIcon name="person" className="text-xl" />
                        </div>
                        <input
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder={
                            accountType === "customer" ? "Nadia Kusuma Wardani" : "Raka Aditya"
                          }
                          className="block w-full rounded-xl border border-outline-variant/40 bg-surface pl-11 pr-4 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1">
                          Alamat Email *
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-on-surface-variant/60">
                            <MaterialIcon name="mail" className="text-xl" />
                          </div>
                          <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder={
                              accountType === "customer"
                                ? "anindya@gmail.com"
                                : "budi@travelanda.com"
                            }
                            className="block w-full rounded-xl border border-outline-variant/40 bg-surface pl-11 pr-4 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1">
                          {accountType === "customer"
                            ? "Nomor WhatsApp Aktif *"
                            : "Nomor WhatsApp Pemilik *"}
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-on-surface-variant/60">
                            <MaterialIcon name="call" className="text-xl" />
                          </div>
                          <input
                            type="tel"
                            required
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            placeholder="085291043312"
                            className="block w-full rounded-xl border border-outline-variant/40 bg-surface pl-11 pr-4 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1">
                          Kata Sandi *
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-on-surface-variant/60">
                            <MaterialIcon name="lock" className="text-xl" />
                          </div>
                          <input
                            type={showPassword ? "text" : "password"}
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Minimal 6 karakter"
                            className="block w-full rounded-xl border border-outline-variant/40 bg-surface pl-11 pr-11 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-on-surface-variant hover:text-on-surface"
                          >
                            <MaterialIcon
                              name={showPassword ? "visibility_off" : "visibility"}
                              className="text-xl"
                            />
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1">
                          Konfirmasi Kata Sandi *
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-on-surface-variant/60">
                            <MaterialIcon name="lock" className="text-xl" />
                          </div>
                          <input
                            type={showPassword ? "text" : "password"}
                            required
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Ulangi kata sandi"
                            className="block w-full rounded-xl border border-outline-variant/40 bg-surface pl-11 pr-4 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                        </div>
                      </div>
                    </div>

                    {accountType === "customer" && (
                      <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/30 flex items-start gap-2.5 text-xs text-on-surface-variant">
                        <MaterialIcon name="verified_user" className="text-primary text-lg shrink-0 mt-0.5" />
                        <span>
                          Dengan membuat Akun Wisatawan, seluruh E-Tiket, pengingat WhatsApp H-1, dan daftar penumpang tersimpan Anda akan terhubung secara otomatis.
                        </span>
                      </div>
                    )}

                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-on-primary shadow-sm hover:bg-primary-hover transition disabled:opacity-60 cursor-pointer"
                      >
                        {isLoading ? (
                          <>
                            <MaterialIcon name="progress_activity" className="text-base animate-spin" />
                            <span>Membuat Akun...</span>
                          </>
                        ) : accountType === "customer" ? (
                          <>
                            <span>Daftar & Buka Portal Wisatawan</span>
                            <MaterialIcon name="check_circle" className="text-base" />
                          </>
                        ) : (
                          <>
                            <span>Lanjutkan ke Informasi Bisnis</span>
                            <MaterialIcon name="arrow_forward" className="text-base" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 2: Business Info (Agent Only) */}
                {accountType === "agent_owner" && step === 2 && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1">
                          Nama Usaha Tour & Travel *
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-on-surface-variant/60">
                            <MaterialIcon name="business" className="text-xl" />
                          </div>
                          <input
                            type="text"
                            required
                            value={businessName}
                            onChange={(e) => setBusinessName(e.target.value)}
                            placeholder="Pesona Merapi Tour"
                            className="block w-full rounded-xl border border-outline-variant/40 bg-surface pl-11 pr-4 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1">
                          Kota Operasional *
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-on-surface-variant/60">
                            <MaterialIcon name="location_on" className="text-xl" />
                          </div>
                          <input
                            type="text"
                            required
                            value={city}
                            onChange={(e) => setCity(e.target.value)}
                            placeholder="Sleman / Yogyakarta"
                            className="block w-full rounded-xl border border-outline-variant/40 bg-surface pl-11 pr-4 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Slug Input & Live Preview */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider">
                          Slug URL Storefront *
                        </label>
                        <span className="text-xs text-on-surface-variant">
                          Hanya huruf kecil, angka, dan tanda strip (-)
                        </span>
                      </div>
                      <div className="relative rounded-xl shadow-sm">
                        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-on-surface-variant/60">
                          <MaterialIcon name="language" className="text-xl" />
                        </div>
                        <input
                          type="text"
                          required
                          value={slug}
                          onChange={(e) => {
                            setIsSlugManual(true);
                            setSlug(generateSlug(e.target.value));
                          }}
                          placeholder="pesona-merapi"
                          className="block w-full rounded-xl border border-outline-variant/40 bg-surface pl-11 pr-24 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                        />
                        <div className="absolute inset-y-0 right-0 flex items-center pr-3.5">
                          {slugChecking ? (
                            <MaterialIcon name="progress_activity" className="text-base animate-spin text-on-surface-variant" />
                          ) : isSlugAvailable === true ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                              <MaterialIcon name="check_circle" className="text-xs" />
                              Tersedia
                            </span>
                          ) : isSlugAvailable === false ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600">
                              <MaterialIcon name="error" className="text-xs" />
                              Terpakai
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="mt-1.5 flex items-center gap-1.5 text-xs text-on-surface-variant bg-surface-container-low border border-outline-variant/30 rounded-lg px-3 py-1.5">
                        <MaterialIcon name="auto_awesome" className="text-sm text-secondary" />
                        <span>Preview Link: </span>
                        <span className="font-mono text-primary font-semibold truncate">
                          nusabook.id/{slug || "nama-agen"}
                        </span>
                      </div>
                    </div>

                    {/* Office Address */}
                    <div>
                      <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1">
                        Alamat Kantor Operasional *
                      </label>
                      <textarea
                        required
                        rows={2}
                        value={officeAddress}
                        onChange={(e) => setOfficeAddress(e.target.value)}
                        placeholder="Jl. Kaliurang KM 21, Hargobinangun, Pakem, Sleman"
                        className="block w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                      />
                    </div>

                    {/* Business WhatsApp */}
                    <div>
                      <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1">
                        Nomor WhatsApp Khusus Reservasi Tamu *
                      </label>
                      <div className="relative rounded-xl shadow-sm">
                        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-on-surface-variant/60">
                          <MaterialIcon name="call" className="text-xl" />
                        </div>
                        <input
                          type="tel"
                          required
                          value={businessWhatsapp}
                          onChange={(e) => setBusinessWhatsapp(e.target.value)}
                          placeholder="085643198201"
                          className="block w-full rounded-xl border border-outline-variant/40 bg-surface pl-11 pr-4 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                        />
                      </div>
                    </div>

                    {/* Bank Information for Payout */}
                    <div className="border-t border-outline-variant/20 pt-4">
                      <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider mb-3">
                        Informasi Rekening Bank Pencairan Dana
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                            Nama Bank *
                          </label>
                          <select
                            value={bankName}
                            onChange={(e) => setBankName(e.target.value)}
                            className="block w-full rounded-xl border border-outline-variant/40 bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          >
                            <option value="BCA">BCA</option>
                            <option value="Bank Mandiri">Bank Mandiri</option>
                            <option value="BNI">BNI</option>
                            <option value="BRI">BRI</option>
                            <option value="BSI">BSI</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                            Nomor Rekening *
                          </label>
                          <input
                            type="text"
                            required
                            value={bankAccountNumber}
                            onChange={(e) => setBankAccountNumber(e.target.value)}
                            placeholder="8820192831"
                            className="block w-full rounded-xl border border-outline-variant/40 bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                            Nama Pemilik Rekening *
                          </label>
                          <input
                            type="text"
                            required
                            value={bankAccountName}
                            onChange={(e) => setBankAccountName(e.target.value)}
                            placeholder="Raka Aditya"
                            className="block w-full rounded-xl border border-outline-variant/40 bg-surface px-3 py-2 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Description (Optional) */}
                    <div>
                      <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1">
                        Deskripsi Singkat Usaha (Opsional)
                      </label>
                      <textarea
                        rows={2}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Spesialis paket wisata alam Merapi, sunrise trip, dan sewa jeep lava tour terpercaya."
                        className="block w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                      />
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-3 pt-4">
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMessage(null);
                          setStep(1);
                        }}
                        disabled={isLoading}
                        className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-outline-variant/30 px-4 py-3 text-sm font-semibold text-on-surface-variant hover:bg-surface-container transition disabled:opacity-50"
                      >
                        <MaterialIcon name="arrow_back" className="text-base" />
                        <span>Kembali</span>
                      </button>

                      <button
                        type="submit"
                        disabled={isLoading || isSlugAvailable === false}
                        className="flex-[2] flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-on-primary shadow-sm hover:bg-primary-hover transition disabled:opacity-60"
                      >
                        {isLoading ? (
                          <>
                            <MaterialIcon name="progress_activity" className="text-base animate-spin" />
                            <span>Mendaftarkan Agen...</span>
                          </>
                        ) : (
                          <>
                            <span>Selesaikan Pendaftaran</span>
                            <MaterialIcon name="check_circle" className="text-base" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </form>

              {/* Login Link */}
              <div className="mt-6 border-t border-outline-variant/20 pt-6 text-center">
                <p className="text-sm text-on-surface-variant">
                  Sudah memiliki akun?{" "}
                  <Link
                    href={`/login?role=${accountType === "customer" ? "customer" : "agent"}`}
                    className="font-bold text-secondary hover:underline transition-colors"
                  >
                    Masuk di Sini
                  </Link>
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
