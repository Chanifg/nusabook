"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MaterialIcon } from "@/components/ui/icon";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    searchParams.get("error") === "link_invalid"
      ? "Tautan reset kata sandi sudah kedaluwarsa atau tidak valid. Silakan minta tautan baru di halaman Login."
      : null
  );
  const [isSuccess, setIsSuccess] = useState(false);

  useEffect(() => {
    let mounted = true;

    const checkSession = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (mounted && data.session) {
          setSessionReady(true);
        }
      } finally {
        if (mounted) setCheckingSession(false);
      }
    };

    void checkSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) {
        setSessionReady(true);
        setErrorMessage(null);
        setCheckingSession(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (newPassword.length < 8) {
      setErrorMessage("Kata sandi baru minimal 8 karakter.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage("Konfirmasi kata sandi tidak cocok.");
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        setErrorMessage(error.message || "Gagal memperbarui kata sandi.");
        return;
      }

      setIsSuccess(true);
      await supabase.auth.signOut();
    } catch {
      setErrorMessage("Terjadi kesalahan saat menyimpan kata sandi baru.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface font-body-regular text-on-surface antialiased flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center px-4">
        <Link href="/" className="inline-flex items-center gap-2 justify-center mb-6">
          <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center font-bold text-xl shadow-sm">
            N
          </div>
          <span className="font-headline-sm text-2xl font-extrabold text-primary tracking-tight">
            Nusabook
          </span>
        </Link>

        <h1 className="font-headline-md text-2xl font-extrabold text-on-surface tracking-tight">
          Buat Kata Sandi Baru
        </h1>
        <p className="mt-2 text-sm text-on-surface-variant">
          Masukkan kata sandi baru untuk mengamankan kembali akun Nusabook Anda.
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="bg-surface-container-lowest py-8 px-6 sm:px-8 shadow-sm rounded-2xl border border-outline-variant/25">
          {isSuccess ? (
            <div className="text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <MaterialIcon name="check_circle" className="text-3xl" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-on-surface">
                  Kata Sandi Berhasil Diperbarui
                </h2>
                <p className="text-sm text-on-surface-variant">
                  Silakan masuk kembali menggunakan kata sandi baru Anda.
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.push("/login")}
                className="w-full py-2.5 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-sm transition-colors cursor-pointer"
              >
                Lanjut ke Halaman Login
              </button>
            </div>
          ) : checkingSession ? (
            <div className="py-8 text-center space-y-2 text-sm text-on-surface-variant">
              <MaterialIcon name="hourglass_top" className="text-2xl text-primary animate-pulse" />
              <p>Memverifikasi tautan pemulihan kata sandi...</p>
            </div>
          ) : !sessionReady ? (
            <div className="text-center space-y-4">
              <div className="w-12 h-12 mx-auto rounded-full bg-amber-50 text-amber-600 flex items-center justify-center">
                <MaterialIcon name="link_off" className="text-2xl" />
              </div>
              <p className="text-sm text-on-surface-variant">
                {errorMessage ||
                  "Sesi reset kata sandi tidak ditemukan atau tautan sudah kedaluwarsa. Silakan minta tautan baru."}
              </p>
              <Link
                href="/login"
                className="inline-flex items-center justify-center w-full py-2.5 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-sm transition-colors"
              >
                Kembali ke Halaman Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {errorMessage && (
                <div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-xs font-medium flex items-start gap-2">
                  <MaterialIcon name="error" className="text-base shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="new-password"
                  className="block text-sm font-semibold text-on-surface mb-1.5"
                >
                  Kata Sandi Baru
                </label>
                <div className="relative">
                  <input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={8}
                    required
                    placeholder="Minimal 8 karakter"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
                    aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  >
                    <MaterialIcon
                      name={showPassword ? "visibility_off" : "visibility"}
                      className="text-lg"
                    />
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="confirm-password"
                  className="block text-sm font-semibold text-on-surface mb-1.5"
                >
                  Konfirmasi Kata Sandi Baru
                </label>
                <input
                  id="confirm-password"
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={8}
                  required
                  placeholder="Ulangi kata sandi baru"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface" />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
