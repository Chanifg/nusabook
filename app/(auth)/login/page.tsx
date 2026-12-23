"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MaterialIcon } from "@/components/ui/icon";
import { saveCustomerSession } from "@/lib/customer-session";
import type { UserRole } from "@/types/database.types";

const VALID_ROLES: UserRole[] = [
  "superadmin",
  "super_admin",
  "agent_owner",
  "agent_staff",
  "customer",
];

function isValidRole(value: unknown): value is UserRole {
  return typeof value === "string" && VALID_ROLES.includes(value as UserRole);
}

function isSafeInternalRedirect(target: string | null): target is string {
  return Boolean(target && target.startsWith("/") && !target.startsWith("//"));
}

function resolveRoleRedirect(role: UserRole, redirectTarget: string | null): string {
  const safeTarget = isSafeInternalRedirect(redirectTarget) ? redirectTarget : null;

  if (role === "superadmin" || role === "super_admin") {
    if (safeTarget && !safeTarget.startsWith("/account")) {
      return safeTarget;
    }
    return "/admin";
  }

  if (role === "customer") {
    if (
      safeTarget &&
      !safeTarget.startsWith("/admin") &&
      !safeTarget.startsWith("/dashboard")
    ) {
      return safeTarget;
    }
    return "/account";
  }

  // agent_owner or agent_staff
  if (
    safeTarget &&
    !safeTarget.startsWith("/admin") &&
    !safeTarget.startsWith("/account")
  ) {
    return safeTarget;
  }
  return "/dashboard";
}

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();

  const [redirectTarget, setRedirectTarget] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotSuccess, setForgotSuccess] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);

  const routeAuthenticatedUser = useCallback(
    async (
      userId: string,
      userEmail: string | undefined,
      metadataRole: unknown,
      target: string | null,
      recordActivity = false
    ): Promise<boolean> => {
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("full_name, phone_number, role")
        .eq("id", userId)
        .maybeSingle();

      if (profileError) {
        return false;
      }

      const resolvedRole = isValidRole(profile?.role)
        ? profile.role
        : isValidRole(metadataRole)
          ? metadataRole
          : null;

      if (!resolvedRole) {
        return false;
      }

      if (resolvedRole === "customer") {
        saveCustomerSession({
          id: userId,
          fullName:
            profile?.full_name || userEmail?.split("@")[0] || "Pelanggan Nusabook",
          email: userEmail || email.trim(),
          phoneNumber: profile?.phone_number || "",
          role: "customer",
          whatsappReminderEnabled: true,
        });
      }

      if (recordActivity) {
        fetch("/api/activity-log", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            action: "LOGIN",
            description: `Pengguna masuk sebagai ${resolvedRole}`,
            metadata: { role: resolvedRole },
          }),
        }).catch(() => null);
      }

      router.replace(resolveRoleRedirect(resolvedRole, target));
      router.refresh();
      return true;
    },
    [email, router, supabase]
  );

  useEffect(() => {
    let active = true;
    let parsedRedirect: string | null = null;

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const redirectParam = params.get("redirect");
      if (isSafeInternalRedirect(redirectParam)) {
        parsedRedirect = redirectParam;
        setRedirectTarget(redirectParam);
      }
    }

    const checkExistingSession = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (active && user) {
          await routeAuthenticatedUser(
            user.id,
            user.email,
            user.user_metadata?.role,
            parsedRedirect
          );
        }
      } catch {
        // Abaikan jika sesi belum tersedia
      }
    };

    checkExistingSession();
    return () => {
      active = false;
    };
  }, [routeAuthenticatedUser, supabase.auth]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && showForgotModal) {
        setShowForgotModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showForgotModal]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage("Silakan masukkan email dan kata sandi Anda.");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setErrorMessage("Format email tidak valid.");
      return;
    }

    setIsLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error || !data?.user) {
        const msg = error?.message.toLowerCase() || "";
        if (
          msg.includes("invalid login credentials") ||
          msg.includes("invalid_grant")
        ) {
          setErrorMessage("Email atau kata sandi yang Anda masukkan salah.");
        } else if (msg.includes("email not confirmed")) {
          setErrorMessage(
            "Email Anda belum dikonfirmasi. Silakan periksa kotak masuk email Anda."
          );
        } else {
          setErrorMessage(
            "Gagal masuk ke akun. Pastikan akun terdaftar dan periksa koneksi Anda."
          );
        }
        setIsLoading(false);
        return;
      }

      const routed = await routeAuthenticatedUser(
        data.user.id,
        data.user.email,
        data.user.user_metadata?.role,
        redirectTarget,
        true
      );

      if (!routed) {
        await supabase.auth.signOut();
        setErrorMessage(
          "Profil akun tidak ditemukan atau peran belum dikonfigurasi. Silakan hubungi administrator."
        );
        setIsLoading(false);
      }
    } catch {
      setErrorMessage(
        "Terjadi kesalahan sistem saat mencoba masuk. Silakan coba lagi."
      );
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);

    if (!forgotEmail.trim()) {
      setForgotError("Silakan masukkan alamat email akun Anda.");
      return;
    }

    setForgotLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        forgotEmail.trim(),
        {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        }
      );

      if (error) {
        const errMsg = error.message || "";
        if (
          error.status === 429 ||
          /rate limit|too many requests|for security purposes|after \d+ seconds/i.test(errMsg)
        ) {
          setForgotError(
            "Batas pengiriman email reset kata sandi tercapai. Tunggu beberapa saat (atau reset langsung melalui Supabase Dashboard) sebelum mencoba lagi."
          );
        } else {
          setForgotError(
            errMsg || "Permintaan reset kata sandi gagal. Silakan coba lagi."
          );
        }
      } else {
        setForgotSuccess(true);
      }
    } catch {
      setForgotError(
        "Terjadi kesalahan sistem. Silakan coba beberapa saat lagi."
      );
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface font-body-regular text-on-surface antialiased flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      {/* Brand Header */}
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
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
              Portal Terpadu
            </span>
          </div>
        </Link>

        <h2 className="mt-6 text-2xl sm:text-3xl font-extrabold text-on-surface tracking-tight">
          Masuk ke Akun Nusabook
        </h2>
        <p className="mt-2 text-sm text-on-surface-variant">
          Satu pintu masuk untuk Wisatawan, Mitra Agen Travel, dan Administrator.
        </p>
      </div>

      {/* Main Card */}
      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-surface-container-lowest py-8 px-6 shadow-sm border border-outline-variant/30 rounded-2xl sm:px-10">
          {/* Error Banner */}
          {errorMessage && (
            <div className="mb-6 rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800 flex items-start gap-3">
              <MaterialIcon
                name="error"
                className="text-xl text-rose-600 shrink-0 mt-0.5"
              />
              <div className="flex-1 font-medium">{errorMessage}</div>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-5">
            {/* Email Input */}
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1.5"
              >
                Alamat Email
              </label>
              <div className="relative rounded-xl shadow-sm">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-on-surface-variant/60">
                  <MaterialIcon name="mail" className="text-xl" />
                </div>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="block w-full rounded-xl border border-outline-variant/40 bg-surface pl-11 pr-4 py-2.5 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition"
                />
              </div>
            </div>

            {/* Password Input */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold text-on-surface uppercase tracking-wider"
                >
                  Kata Sandi
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(email);
                    setForgotSuccess(false);
                    setForgotError(null);
                    setShowForgotModal(true);
                  }}
                  className="text-xs font-semibold text-primary hover:text-primary-hover transition-colors"
                >
                  Lupa kata sandi?
                </button>
              </div>
              <div className="relative rounded-xl shadow-sm">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-on-surface-variant/60">
                  <MaterialIcon name="lock" className="text-xl" />
                </div>
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="block w-full rounded-xl border border-outline-variant/40 bg-surface pl-11 pr-11 py-2.5 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-on-surface-variant hover:text-on-surface focus:outline-none"
                  aria-label={showPassword ? "Sembunyikan sandi" : "Tampilkan sandi"}
                >
                  <MaterialIcon
                    name={showPassword ? "visibility_off" : "visibility"}
                    className="text-xl"
                  />
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <div>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-on-primary shadow-sm hover:bg-primary-hover focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:opacity-60 transition duration-150 cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <MaterialIcon
                      name="progress_activity"
                      className="text-xl animate-spin"
                    />
                    <span>Memverifikasi akun...</span>
                  </>
                ) : (
                  <>
                    <span>Masuk</span>
                    <MaterialIcon name="arrow_forward" className="text-base" />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Registration Links */}
          <div className="mt-6 border-t border-outline-variant/20 pt-6 text-center space-y-2">
            <p className="text-sm text-on-surface-variant">
              Belum memiliki akun?
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm">
              <Link
                href="/register?role=customer"
                className="font-bold text-secondary hover:underline transition-colors"
              >
                Daftar Wisatawan
              </Link>
              <span className="text-outline-variant">|</span>
              <Link
                href="/register?role=agent"
                className="font-bold text-primary hover:underline transition-colors"
              >
                Daftar Mitra Travel
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface-container-lowest p-6 shadow-xl border border-outline-variant/30">
            <h3 className="text-lg font-bold text-on-surface mb-2">
              Atur Ulang Kata Sandi
            </h3>
            <p className="text-sm text-on-surface-variant mb-4">
              Masukkan alamat email yang terdaftar. Kami akan mengirimkan tautan
              untuk mengatur ulang kata sandi Anda.
            </p>

            {forgotSuccess ? (
              <div className="space-y-4">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800 flex items-start gap-3">
                  <MaterialIcon
                    name="check_circle"
                    className="text-xl text-emerald-600 shrink-0 mt-0.5"
                  />
                  <div>
                    Tautan reset kata sandi telah dikirim ke email Anda. Silakan
                    periksa folder inbox atau spam.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="w-full rounded-xl bg-primary py-2.5 text-sm font-semibold text-on-primary hover:bg-primary-hover transition"
                >
                  Tutup
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                {forgotError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                    {forgotError}
                  </div>
                )}
                <div>
                  <label
                    htmlFor="forgot-email"
                    className="block text-xs font-semibold text-on-surface mb-1"
                  >
                    Email Akun
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full rounded-xl border border-outline-variant/40 bg-surface px-3.5 py-2 text-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(false)}
                    className="rounded-xl border border-outline-variant/30 px-4 py-2 text-sm font-semibold text-on-surface-variant hover:bg-surface-container transition"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary-hover transition disabled:opacity-60"
                  >
                    {forgotLoading ? (
                      <MaterialIcon
                        name="progress_activity"
                        className="text-base animate-spin"
                      />
                    ) : (
                      "Kirim Tautan"
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
