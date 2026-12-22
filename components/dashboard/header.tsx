"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MaterialIcon } from "@/components/ui/icon";

interface HeaderProps {
  businessName?: string;
  userName?: string;
  userEmail?: string;
  agentSlug?: string;
  isVerified?: boolean;
  escrowBalanceFormatted?: string;
  onOpenMobileMenu?: () => void;
}

export function Header({
  businessName = "Mitra Tour & Travel",
  userName = "Mitra Operasional",
  userEmail = "",
  agentSlug = "",
  isVerified = false,
  onOpenMobileMenu,
}: HeaderProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const initials =
    userName
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "MO";

  useEffect(() => {
    if (!menuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch (err) {
      console.error("Logout error:", err);
    } finally {
      setMenuOpen(false);
      router.push("/login");
      router.refresh();
    }
  };

  return (
    <header className="fixed top-0 left-0 lg:left-72 right-0 h-16 bg-surface-container-lowest/95 backdrop-blur-md border-b border-outline-variant/20 z-40 flex items-center justify-between px-space-md sm:px-space-lg">
      <div className="flex items-center gap-space-sm">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
          aria-label="Buka navigasi"
        >
          <MaterialIcon name="menu" className="text-2xl" />
        </button>

        <div className="flex items-center gap-space-xs font-caption text-caption text-on-surface-variant">
          <span className="hidden sm:inline">Panel Mitra</span>
          <MaterialIcon name="chevron_right" className="text-xs hidden sm:inline" />
          <span className="text-on-surface font-semibold truncate max-w-[200px] sm:max-w-[280px]">
            {businessName}
          </span>
        </div>
      </div>

      {/* Profile Dropdown */}
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label="Menu profil akun"
          className="flex items-center gap-space-sm min-h-[44px] min-w-[44px] px-2 py-1.5 rounded-xl hover:bg-surface-container-low transition-colors cursor-pointer"
        >
          <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-bold text-xs shadow-sm shrink-0">
            {initials}
          </div>
          <div className="hidden sm:flex flex-col text-left max-w-[200px]">
            <span className="font-body-semibold text-body-semibold leading-tight text-on-surface truncate">
              {userName}
            </span>
            <span className="font-caption text-caption text-on-surface-variant truncate">
              {userEmail || "Pemilik Usaha"}
            </span>
          </div>
          <MaterialIcon
            name={menuOpen ? "expand_less" : "expand_more"}
            className="text-lg text-on-surface-variant hidden sm:inline"
          />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 top-14 w-64 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xl p-2 z-50"
          >
            <div className="px-3 py-2.5 border-b border-outline-variant/20 mb-1">
              <p className="text-sm font-bold text-on-surface truncate">{userName}</p>
              {userEmail && (
                <p className="text-xs text-on-surface-variant truncate mt-0.5">{userEmail}</p>
              )}
              <span
                className={`inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  isVerified
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isVerified ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                {isVerified ? "Mitra Terverifikasi" : "Menunggu Verifikasi"}
              </span>
            </div>

            <Link
              href="/dashboard/profile"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-sm text-on-surface hover:bg-surface-container-low transition-colors"
            >
              <MaterialIcon name="manage_accounts" className="text-lg text-on-surface-variant" />
              <span>Pengaturan Akun</span>
            </Link>

            {agentSlug && (
              <Link
                href={`/${agentSlug}`}
                target="_blank"
                rel="noopener noreferrer"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-sm text-on-surface hover:bg-surface-container-low transition-colors"
              >
                <MaterialIcon name="storefront" className="text-lg text-on-surface-variant" />
                <span>Buka Storefront</span>
              </Link>
            )}

            <div className="my-1 border-t border-outline-variant/20" />

            <button
              type="button"
              role="menuitem"
              disabled={isLoggingOut}
              onClick={handleLogout}
              className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-sm font-semibold text-error hover:bg-error-container/20 transition-colors cursor-pointer disabled:opacity-60"
            >
              <MaterialIcon name="logout" className="text-lg" />
              <span>{isLoggingOut ? "Keluar..." : "Keluar Akun"}</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
