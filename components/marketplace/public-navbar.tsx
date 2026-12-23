"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MaterialIcon } from "@/components/ui/icon";
import { BookingRetrieveModal } from "@/components/marketplace/booking-retrieve-modal";
import { createClient } from "@/lib/supabase/client";
import {
  getCustomerSession,
  clearCustomerSession,
  type CustomerProfileSession,
} from "@/lib/customer-session";

interface PublicNavbarProps {
  printHidden?: boolean;
  customerOverride?: CustomerProfileSession | null;
  onLogout?: () => void;
}

export function PublicNavbar({
  printHidden = false,
  customerOverride,
  onLogout,
}: PublicNavbarProps) {
  const router = useRouter();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isTrackModalOpen, setIsTrackModalOpen] = useState(false);
  const [customerSession, setCustomerSession] =
    useState<CustomerProfileSession | null>(null);

  useEffect(() => {
    setCustomerSession(getCustomerSession());
  }, []);

  const activeCustomer =
    customerOverride !== undefined ? customerOverride : customerSession;

  const handleAuthAction = async () => {
    setIsProfileOpen(false);
    if (!activeCustomer) {
      router.push("/login");
      return;
    }
    if (onLogout) {
      onLogout();
      return;
    }
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // ignore signOut network errors
    }
    clearCustomerSession();
    setCustomerSession(null);
    router.push("/login");
  };

  return (
    <>
      <header
        className={`fixed top-0 w-full z-50 bg-surface/95 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.06)] border-b border-outline-variant/15 transition-all duration-300 ${
          printHidden ? "print:hidden" : ""
        }`}
      >
        <div className="h-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 flex items-center justify-between">
          {/* LEFT: Logo + Navigation Pills */}
          <div className="flex items-center gap-3">
            <Link className="flex items-center gap-space-xs" href="/">
              <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center font-bold text-lg shadow-sm">
                N
              </div>
              <span className="font-headline-sm text-headline-sm font-bold text-primary transition-colors">
                Nusabook
              </span>
            </Link>

            <Link
              href="/explore"
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold transition-all shadow-sm"
            >
              <MaterialIcon name="explore" className="text-[14px]" />
              Jelajah Wisata
            </Link>
            <button
              type="button"
              onClick={() => setIsTrackModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-sm cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200"
              title="Lacak atau Buka Kembali E-Tiket Anda"
            >
              <MaterialIcon name="confirmation_number" className="text-sm" />
              <span>Cek Tiket Saya</span>
            </button>
            <Link
              href="/register?role=agent"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-sm bg-orange-500 hover:bg-orange-600 text-white"
              title="Pendaftaran Agen Tour & Travel Baru"
            >
              <MaterialIcon name="handshake" className="text-sm" />
              <span>Gabung Mitra</span>
            </Link>
          </div>

          <div className="flex items-center gap-space-md">
            <div className="relative">
              <button
                className="w-9 h-9 rounded-lg flex items-center justify-center transition-all text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                type="button"
              >
                <MaterialIcon name="notifications" className="text-[22px]" />
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-secondary-container" />
              </button>
            </div>

            {/* Profile Dropdown Container */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsProfileOpen(!isProfileOpen)}
                className="flex items-center gap-space-sm pl-space-xs cursor-pointer p-1.5 rounded-xl transition-colors hover:bg-surface-container-low text-on-surface"
              >
                <div className="w-8 h-8 rounded-full bg-primary-container text-primary font-bold text-xs flex items-center justify-center shadow-sm">
                  {activeCustomer
                    ? activeCustomer.fullName.charAt(0).toUpperCase()
                    : "PN"}
                </div>
                <div className="hidden sm:flex flex-col text-left">
                  <span className="font-body-semibold text-body-semibold leading-tight font-bold text-on-surface">
                    {activeCustomer ? activeCustomer.fullName : "Portal Akses"}
                  </span>
                  <span className="font-caption text-caption text-outline">
                    {activeCustomer ? "Akun Wisatawan" : "Wisatawan & Mitra"}
                  </span>
                </div>
                <MaterialIcon
                  name="expand_more"
                  className={`text-lg transition-transform duration-200 text-on-surface-variant ${
                    isProfileOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {/* Profile Dropdown Menu */}
              {isProfileOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-surface-container-lowest rounded-xl shadow-xl border border-outline-variant/20 py-2 z-50 text-xs text-on-surface">
                  <div className="px-4 py-2.5 border-b border-outline-variant/15">
                    <p className="font-body-semibold text-on-surface font-bold text-xs">
                      {activeCustomer
                        ? activeCustomer.fullName
                        : "Akses Akun NusaBook"}
                    </p>
                    <p className="text-on-surface-variant text-[11px]">
                      {activeCustomer
                        ? activeCustomer.email
                        : "Pilih Portal Wisatawan atau Mitra"}
                    </p>
                  </div>
                  <div className="py-1">
                    {activeCustomer && (
                      <Link
                        href="/account"
                        onClick={() => setIsProfileOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2.5 text-on-surface hover:bg-surface-container-low font-body-semibold transition-colors font-bold"
                      >
                        <MaterialIcon
                          name="confirmation_number"
                          className="text-base text-primary"
                        />
                        <span>Portal Wisatawan (Tiket Saya)</span>
                      </Link>
                    )}
                    <Link
                      href="/dashboard"
                      onClick={() => setIsProfileOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2.5 text-on-surface hover:bg-surface-container-low font-body-semibold transition-colors"
                    >
                      <MaterialIcon
                        name="dashboard"
                        className="text-base text-primary"
                      />
                      <span>Dashboard Mitra Travel</span>
                    </Link>
                    {activeCustomer ? (
                      <button
                        type="button"
                        onClick={handleAuthAction}
                        className="w-full text-left flex items-center gap-2.5 px-4 py-2.5 text-error font-body-semibold hover:bg-error-container/20 transition-colors cursor-pointer"
                      >
                        <MaterialIcon
                          name="logout"
                          className="text-base text-error"
                        />
                        <span>Ganti Akun / Keluar</span>
                      </button>
                    ) : (
                      <Link
                        href="/login"
                        onClick={() => setIsProfileOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2.5 text-error font-body-semibold hover:bg-error-container/20 transition-colors"
                      >
                        <MaterialIcon
                          name="login"
                          className="text-base text-error"
                        />
                        <span>Masuk Akun</span>
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <BookingRetrieveModal
        open={isTrackModalOpen}
        onClose={() => setIsTrackModalOpen(false)}
      />
    </>
  );
}
