"use client";

import { useState, useRef, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MaterialIcon } from "@/components/ui/icon";

export type AdminTabKey =
  | "overview"
  | "activity"
  | "accounts"
  | "kyc"
  | "payout"
  | "transactions"
  | "audit"
  | "settings";

const ADMIN_NAV_ITEMS: Array<{
  key: AdminTabKey;
  label: string;
  icon: string;
  superAdminOnly?: boolean;
}> = [
  { key: "overview", label: "Platform Overview", icon: "dashboard" },
  {
    key: "activity",
    label: "Monitoring Aktivitas",
    icon: "visibility",
    superAdminOnly: true,
  },
  {
    key: "accounts",
    label: "Manajemen & Verifikasi Akun",
    icon: "manage_accounts",
    superAdminOnly: true,
  },
  { key: "kyc", label: "Verifikasi Mitra", icon: "verified_user" },
  { key: "payout", label: "Ledger & Payout 2%", icon: "account_balance_wallet" },
  { key: "transactions", label: "Manajemen Transaksi", icon: "receipt_long" },
  { key: "audit", label: "Audit Log & Keamanan", icon: "security" },
  { key: "settings", label: "Pengaturan Platform", icon: "tune" },
];

interface AdminShellProps {
  adminName: string;
  adminEmail?: string;
  initials: string;
  userRole?: string;
  pendingKycCount: number;
  pendingPayoutCount: number;
  pendingPaymentCount?: number;
  children: React.ReactNode;
}

function AdminShellInner({
  adminName,
  adminEmail = "",
  initials,
  userRole = "super_admin",
  pendingKycCount,
  pendingPayoutCount,
  pendingPaymentCount = 0,
  children,
}: AdminShellProps) {
  const isSuperAdmin = userRole === "super_admin" || userRole === "superadmin";
  const visibleNavItems = ADMIN_NAV_ITEMS.filter(
    (item) => !item.superAdminOnly || isSuperAdmin
  );
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();

  const rawTab = searchParams.get("tab") as AdminTabKey | null;
  const activeTab: AdminTabKey =
    rawTab && ADMIN_NAV_ITEMS.some((i) => i.key === rawTab)
      ? rawTab
      : "overview";

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showNotifPopover, setShowNotifPopover] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [globalQuery, setGlobalQuery] = useState(searchParams.get("q") || "");
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showProfileMenu) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target as Node)
      ) {
        setShowProfileMenu(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowProfileMenu(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showProfileMenu]);

  const handleGlobalSearch = (value: string) => {
    setGlobalQuery(value);
    const params = new URLSearchParams(searchParams.toString());
    if (value.trim()) {
      params.set("q", value.trim());
    } else {
      params.delete("q");
    }
    const qs = params.toString();
    router.replace(qs ? `/admin?${qs}` : "/admin", { scroll: false });
  };

  const handleSignOut = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.error("Logout error:", err);
    } finally {
      setShowProfileMenu(false);
      router.push("/login");
      router.refresh();
    }
  };

  const totalNotifications =
    pendingKycCount + pendingPayoutCount + pendingPaymentCount;

  return (
    <div className="min-h-screen bg-surface font-body-regular text-on-surface antialiased flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Desktop & Mobile Sidebar */}
      <aside
        className={`fixed left-0 top-0 bottom-0 w-72 bg-surface-container-low border-r border-outline-variant/30 z-50 flex flex-col justify-between shadow-sm transition-transform duration-200 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="flex flex-col">
          {/* Header Branding */}
          <div className="h-16 px-6 flex items-center justify-between border-b border-outline-variant/20 bg-surface/50 backdrop-blur-md">
            <Link href="/admin" className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center text-on-primary shadow-sm font-bold text-base">
                N
              </div>
              <div>
                <span className="font-bold text-base text-primary tracking-tight block leading-none">
                  Nusabook
                </span>
                <span className="text-[11px] text-on-surface-variant font-medium">
                  Super Admin Console
                </span>
              </div>
            </Link>
            <span className="px-2 py-0.5 bg-secondary-container text-on-secondary-container border border-secondary/20 rounded text-[10px] font-bold tracking-wide uppercase">
              Admin Ops
            </span>
          </div>

          {/* Navigation Links */}
          <div className="px-4 py-5">
            <p className="text-[11px] font-bold text-on-surface-variant/70 uppercase tracking-wider mb-2 px-3">
              Menu Utama
            </p>
            <nav className="flex flex-col gap-1 text-sm font-medium">
              {visibleNavItems.map((item) => {
                const isActive = activeTab === item.key;
                const badgeCount =
                  item.key === "kyc"
                    ? pendingKycCount
                    : item.key === "payout"
                      ? pendingPayoutCount
                      : item.key === "transactions"
                        ? pendingPaymentCount
                        : 0;

                return (
                  <Link
                    key={item.key}
                    href={item.key === "overview" ? "/admin" : `/admin?tab=${item.key}`}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl transition-all ${
                      isActive
                        ? "bg-primary text-on-primary font-semibold shadow-sm"
                        : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <MaterialIcon
                        name={item.icon}
                        className={`text-xl ${
                          isActive ? "text-on-primary" : "text-on-surface-variant/70"
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {badgeCount > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isActive
                            ? "bg-white/20 text-white"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Bottom Status */}
        <div className="p-4">
          <div className="p-4 bg-surface-container border border-outline-variant/30 rounded-xl">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider flex items-center gap-1.5">
                <MaterialIcon name="dns" className="text-sm text-primary" />
                SLA &amp; Node
              </span>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            </div>
            <p className="text-xs text-on-surface font-semibold">
              Node Pusat Jakarta ID-JKT01
            </p>
            <p className="text-[11px] text-on-surface-variant mt-0.5">
              99.98% operational uptime.
            </p>
          </div>
        </div>
      </aside>

      {/* Main Container with Left Margin for Sidebar */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        {/* Top Sticky Header */}
        <header className="sticky top-0 z-30 h-16 bg-surface/90 backdrop-blur-md border-b border-outline-variant/20 flex items-center justify-between px-4 sm:px-6 lg:px-8 gap-3">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-outline-variant/30 text-on-surface-variant hover:bg-surface-container-high"
              aria-label="Buka menu navigasi"
            >
              <MaterialIcon name="menu" className="text-xl" />
            </button>

            <div className="flex items-center bg-surface-container-low px-3.5 py-2 rounded-xl w-full gap-2 border border-outline-variant/30 focus-within:border-primary focus-within:bg-surface transition-all">
              <MaterialIcon
                name="search"
                className="text-xl text-on-surface-variant/60 shrink-0"
              />
              <input
                type="text"
                value={globalQuery}
                onChange={(e) => handleGlobalSearch(e.target.value)}
                placeholder="Cari mitra, kode booking, nomor rekening..."
                className="bg-transparent border-none outline-none text-xs sm:text-sm text-on-surface placeholder:text-on-surface-variant/50 w-full"
              />
            </div>

            <div className="hidden xl:flex items-center gap-3 text-xs text-on-surface-variant shrink-0">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>DB 3NF: Operational</span>
              </div>
              <span className="text-outline-variant">•</span>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>Payment: Active</span>
              </div>
              <span className="text-outline-variant">•</span>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>WA Engine: Ready</span>
              </div>
            </div>
          </div>

          {/* Right Header: Actions & Profile */}
          <div className="flex items-center gap-3 sm:gap-4 relative">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowNotifPopover((prev) => !prev)}
                className="relative p-2 rounded-xl text-on-surface-variant hover:bg-surface-container-high transition-colors cursor-pointer"
                title="Notifikasi Operasional"
              >
                <MaterialIcon name="notifications" className="text-xl" />
                {totalNotifications > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-rose-500 rounded-full" />
                )}
              </button>
              <Link
                href="/explore"
                className="p-2 rounded-xl text-on-surface-variant hover:bg-surface-container-high transition-colors"
                title="Lihat Marketplace Publik"
              >
                <MaterialIcon name="open_in_new" className="text-xl" />
              </Link>
            </div>

            {showNotifPopover && (
              <div className="absolute right-0 top-12 w-72 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xl p-4 z-50 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-on-surface uppercase tracking-wider">
                    Antrean Perlu Tindakan
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowNotifPopover(false)}
                    className="text-on-surface-variant hover:text-on-surface"
                  >
                    <MaterialIcon name="close" className="text-base" />
                  </button>
                </div>
                <div className="space-y-2 text-xs">
                  <Link
                    href="/admin?tab=transactions"
                    onClick={() => setShowNotifPopover(false)}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors"
                  >
                    <span>Bukti Transfer Menunggu Validasi</span>
                    <span className="font-bold text-rose-700">{pendingPaymentCount}</span>
                  </Link>
                  <Link
                    href="/admin?tab=kyc"
                    onClick={() => setShowNotifPopover(false)}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors"
                  >
                    <span>Mitra Menunggu Verifikasi</span>
                    <span className="font-bold text-amber-700">{pendingKycCount}</span>
                  </Link>
                  <Link
                    href="/admin?tab=payout"
                    onClick={() => setShowNotifPopover(false)}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container transition-colors"
                  >
                    <span>Payout Menunggu Approval</span>
                    <span className="font-bold text-primary">{pendingPayoutCount}</span>
                  </Link>
                </div>
              </div>
            )}

            <div className="h-7 w-px bg-outline-variant/30" />

            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setShowNotifPopover(false);
                  setShowProfileMenu((prev) => !prev);
                }}
                aria-expanded={showProfileMenu}
                aria-haspopup="menu"
                aria-label="Menu profil Super Admin"
                className="flex items-center gap-2.5 min-h-[44px] min-w-[44px] px-2 py-1 rounded-xl hover:bg-surface-container-high transition-colors cursor-pointer"
              >
                <div className="text-right hidden sm:block max-w-[200px]">
                  <p className="text-xs font-bold text-on-surface leading-tight truncate">
                    {adminName}
                  </p>
                  <p className="text-[11px] text-on-surface-variant truncate">
                    {adminEmail || "Super Admin"}
                  </p>
                </div>
                <div className="w-9 h-9 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold text-xs shadow-sm shrink-0">
                  {initials}
                </div>
                <MaterialIcon
                  name={showProfileMenu ? "expand_less" : "expand_more"}
                  className="text-lg text-on-surface-variant hidden sm:inline"
                />
              </button>

              {showProfileMenu && (
                <div
                  role="menu"
                  className="absolute right-0 top-14 w-64 rounded-2xl bg-surface-container-lowest border border-outline-variant/30 shadow-xl p-2 z-50"
                >
                  <div className="px-3 py-2.5 border-b border-outline-variant/20 mb-1">
                    <p className="text-sm font-bold text-on-surface truncate">
                      {adminName}
                    </p>
                    {adminEmail && (
                      <p className="text-xs text-on-surface-variant truncate mt-0.5">
                        {adminEmail}
                      </p>
                    )}
                    <span className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-primary">
                      Super Admin
                    </span>
                  </div>

                  <Link
                    href="/admin?tab=settings"
                    role="menuitem"
                    onClick={() => setShowProfileMenu(false)}
                    className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-sm text-on-surface hover:bg-surface-container-low transition-colors"
                  >
                    <MaterialIcon
                      name="tune"
                      className="text-lg text-on-surface-variant"
                    />
                    <span>Pengaturan Platform</span>
                  </Link>

                  <Link
                    href="/explore"
                    role="menuitem"
                    onClick={() => setShowProfileMenu(false)}
                    className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-sm text-on-surface hover:bg-surface-container-low transition-colors"
                  >
                    <MaterialIcon
                      name="storefront"
                      className="text-lg text-on-surface-variant"
                    />
                    <span>Marketplace Publik</span>
                  </Link>

                  <div className="my-1 border-t border-outline-variant/20" />

                  <button
                    type="button"
                    role="menuitem"
                    disabled={isLoggingOut}
                    onClick={handleSignOut}
                    className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-sm font-semibold text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <MaterialIcon name="logout" className="text-lg" />
                    <span>
                      {isLoggingOut ? "Keluar..." : "Keluar dari Console"}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Content Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 bg-surface">{children}</main>
      </div>
    </div>
  );
}

export function AdminShell(props: AdminShellProps) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface" />}>
      <AdminShellInner {...props} />
    </Suspense>
  );
}
