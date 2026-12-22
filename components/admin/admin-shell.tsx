"use client";

import { useState } from "react";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/icon";

interface AdminShellProps {
  adminName: string;
  initials: string;
  children: React.ReactNode;
}

export function AdminShell({ adminName, initials, children }: AdminShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { href: "#kyc", icon: "verified_user", label: "Verifikasi Mitra" },
    { href: "#transactions", icon: "receipt_long", label: "Manajemen Transaksi" },
    { href: "#payout", icon: "account_balance_wallet", label: "Ledger & Payout 2%" },
    { href: "#audit", icon: "security", label: "Audit Log & Keamanan" },
  ];

  const SidebarInner = ({ onNavigate }: { onNavigate?: () => void }) => (
    <>
      <div className="flex flex-col">
        <div className="h-16 px-6 flex items-center justify-between border-b border-outline-variant/20 bg-surface/50 backdrop-blur-md">
          <Link href="/admin" onClick={onNavigate} className="flex items-center gap-3">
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
            P2MW Ops
          </span>
        </div>

        <div className="px-4 py-5">
          <p className="text-[11px] font-bold text-on-surface-variant/70 uppercase tracking-wider mb-2 px-3">
            Menu Utama
          </p>
          <nav className="flex flex-col gap-1 text-sm font-medium">
            <Link
              href="/admin"
              onClick={onNavigate}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-primary text-on-primary font-semibold shadow-sm transition-all"
            >
              <MaterialIcon name="dashboard" className="text-xl" />
              <span>Platform Overview</span>
            </Link>
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors"
              >
                <MaterialIcon name={item.icon} className="text-xl text-on-surface-variant/70" />
                <span>{item.label}</span>
              </a>
            ))}
            <Link
              href="/explore"
              onClick={onNavigate}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors mt-2 border-t border-outline-variant/20 pt-3"
            >
              <MaterialIcon name="explore" className="text-xl text-on-surface-variant/70" />
              <span>Lihat Etalase Publik</span>
            </Link>
          </nav>
        </div>
      </div>

      <div className="p-4 bg-surface-container border border-outline-variant/30 m-4 rounded-xl">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider flex items-center gap-1.5">
            <MaterialIcon name="dns" className="text-sm text-primary" />
            SLA &amp; Node
          </span>
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
        </div>
        <p className="text-xs text-on-surface font-semibold">Node Pusat Jakarta ID-JKT01</p>
        <p className="text-[11px] text-on-surface-variant mt-0.5">Operational Realtime Sync</p>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-surface font-body-regular text-on-surface antialiased flex overflow-x-hidden">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:flex fixed left-0 top-0 bottom-0 w-72 bg-surface-container-low border-r border-outline-variant/30 z-40 flex-col justify-between shadow-sm">
        <SidebarInner />
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-surface-container-low h-full flex flex-col justify-between shadow-2xl border-r border-outline-variant/30">
            <SidebarInner onNavigate={() => setMobileMenuOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main Content Container */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-surface/90 backdrop-blur-md border-b border-outline-variant/20 flex items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] p-2 rounded-xl text-on-surface hover:bg-surface-container-high flex items-center justify-center cursor-pointer"
              aria-label="Buka menu navigasi admin"
            >
              <MaterialIcon name="menu" className="text-2xl" />
            </button>

            <div className="hidden sm:flex items-center gap-3 text-xs text-on-surface-variant shrink-0">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>DB 3NF: Operational</span>
              </div>
              <span className="text-outline-variant">•</span>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>Tripay QRIS: Active</span>
              </div>
              <span className="text-outline-variant">•</span>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>WA Engine: Ready</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-bold text-on-surface leading-tight">{adminName}</p>
              <p className="text-[11px] text-on-surface-variant">Super Admin Platform</p>
            </div>
            <div className="w-9 h-9 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold text-xs shadow-sm">
              {initials}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 bg-surface">{children}</main>
      </div>
    </div>
  );
}
