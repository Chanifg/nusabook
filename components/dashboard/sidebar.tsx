"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MaterialIcon } from "@/components/ui/icon";

interface SidebarProps {
  businessName?: string;
  agentSlug?: string;
  isVerified?: boolean;
  isOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({
  businessName = "Mitra Tour & Travel",
  agentSlug = "",
  isVerified = false,
  isOpen = false,
  onClose,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();

  const navItems = [
    {
      name: "Ikhtisar Dashboard",
      href: "/dashboard",
      icon: "space_dashboard",
      exact: true,
    },
    {
      name: "Paket Wisata",
      href: "/dashboard/packages",
      icon: "beach_access",
      exact: false,
    },
    {
      name: "Jadwal & Manifes",
      href: "/dashboard/schedules",
      icon: "calendar_month",
      exact: false,
    },
    {
      name: "Keuangan & Escrow",
      href: "/dashboard/escrow",
      icon: "account_balance_wallet",
      exact: false,
    },
    {
      name: "Pengaturan Akun",
      href: "/dashboard/profile",
      icon: "settings",
      exact: false,
    },
  ];

  const handleLogout = async () => {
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

  const isActive = (itemHref: string, exact: boolean) => {
    if (itemHref === "#") return false;
    if (exact) {
      return pathname === itemHref;
    }
    return pathname.startsWith(itemHref);
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-on-surface/40 backdrop-blur-sm lg:hidden transition-opacity"
          aria-hidden="true"
        />
      )}

      {/* Stitch Canonical Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-full w-72 bg-surface-container-lowest shadow-[0_1px_8px_rgba(0,0,0,0.04)] z-50 flex flex-col justify-between overflow-y-auto transition-transform duration-300 ease-in-out ${
          isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="flex flex-col">
          {/* Header Brand */}
          <div className="p-space-lg bg-surface-container-lowest">
            <div className="flex items-center justify-between">
              <Link href="/dashboard" className="flex items-center gap-space-sm mb-space-xs">
                <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center font-bold text-lg shadow-sm">
                  N
                </div>
                <div className="flex flex-col">
                  <span className="font-title-md text-title-md text-primary font-bold tracking-tight leading-none">
                    NusaBook
                  </span>
                  <span className="font-caption text-caption text-on-surface-variant font-medium">
                    Operator Engine
                  </span>
                </div>
              </Link>
              {/* Close button on mobile */}
              <button
                type="button"
                onClick={onClose}
                className="lg:hidden p-1 rounded-lg text-on-surface-variant hover:bg-surface-container-high"
                aria-label="Tutup Menu"
              >
                <MaterialIcon name="close" className="text-xl" />
              </button>
            </div>

            {/* Operator Verification Chip */}
            <div className="mt-space-sm inline-flex items-center gap-space-xs bg-surface-container-high px-space-sm py-space-xs rounded-lg w-full">
              <MaterialIcon
                name={isVerified ? "verified" : "schedule"}
                className={`text-base shrink-0 ${isVerified ? "text-primary" : "text-amber-600"}`}
              />
              <div className="flex flex-col min-w-0">
                <span className="font-micro-badge text-micro-badge text-on-surface font-semibold truncate max-w-[190px]">
                  {businessName}
                </span>
                <span
                  className={`font-caption text-caption font-medium flex items-center gap-1 ${
                    isVerified ? "text-primary" : "text-amber-700"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isVerified ? "bg-primary animate-pulse" : "bg-amber-500"
                    }`}
                  ></span>
                  {isVerified ? "Terverifikasi Mitra UMKM" : "Menunggu Verifikasi"}
                </span>
              </div>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="flex flex-col gap-1 px-space-md mt-space-xs">
            {navItems.map((item) => {
              const active = isActive(item.href, item.exact);

              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={onClose}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-space-sm px-space-md py-space-sm rounded-lg transition-colors ${
                    active
                      ? "bg-primary-container text-on-primary font-body-semibold shadow-sm"
                      : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                  }`}
                >
                  <MaterialIcon name={item.icon} className="text-xl" />
                  <span className="font-body-regular text-body-regular">{item.name}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Storefront Switcher & Logout */}
        <div className="p-space-md bg-surface-container-lowest border-t border-outline-variant/20 mt-space-lg">

          {agentSlug && (
            <Link
              href={`/${agentSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between w-full px-space-sm py-space-xs rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface transition-colors group"
            >
              <div className="flex items-center gap-space-xs">
                <MaterialIcon
                  name="storefront"
                  className="text-primary text-base group-hover:translate-x-0.5 transition-transform"
                />
                <span className="font-caption text-caption font-semibold">Switch ke Storefront</span>
              </div>
              <MaterialIcon name="open_in_new" className="text-sm text-on-surface-variant" />
            </Link>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center justify-center gap-1.5 w-full mt-space-sm py-2 px-space-sm text-caption font-semibold text-error hover:bg-error-container/20 rounded-lg transition-colors"
          >
            <MaterialIcon name="logout" className="text-base" />
            <span>Keluar Akun</span>
          </button>
        </div>
      </aside>
    </>
  );
}
