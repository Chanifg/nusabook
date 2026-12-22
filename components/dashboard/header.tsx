"use client";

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
  onOpenMobileMenu,
}: HeaderProps) {
  const initials =
    userName
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "MO";

  return (
    <header className="fixed top-0 left-0 lg:left-72 right-0 h-16 bg-surface-container-lowest/95 backdrop-blur-md border-b border-outline-variant/20 z-40 flex items-center justify-between px-space-md sm:px-space-lg">
      <div className="flex items-center gap-space-sm">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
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

      <div className="flex items-center gap-space-sm">
        <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-bold text-xs shadow-sm">
          {initials}
        </div>
        <div className="hidden sm:flex flex-col text-left">
          <span className="font-body-semibold text-body-semibold leading-tight text-on-surface">
            {userName}
          </span>
          <span className="font-caption text-caption text-on-surface-variant">
            Pemilik Usaha
          </span>
        </div>
      </div>
    </header>
  );
}
