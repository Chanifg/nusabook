"use client";

import { useState } from "react";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Header } from "@/components/dashboard/header";

interface DashboardShellProps {
  children: React.ReactNode;
  businessName: string;
  agentSlug?: string;
  userName: string;
  userEmail?: string;
  isVerified?: boolean;
}

export function DashboardShell({
  children,
  businessName,
  agentSlug,
  userName,
  userEmail,
  isVerified = false,
}: DashboardShellProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <div className="bg-background font-body-regular text-body-regular text-on-surface min-h-screen antialiased">
      {/* Sidebar Navigation */}
      <Sidebar
        businessName={businessName}
        agentSlug={agentSlug}
        isVerified={isVerified}
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
      />

      {/* Main Content Area */}
      <div className="pl-0 lg:pl-72 flex flex-col min-h-screen">
        <Header
          businessName={businessName}
          userName={userName}
          userEmail={userEmail}
          agentSlug={agentSlug}
          isVerified={isVerified}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
        />

        <main className="w-full pt-16 bg-background min-h-screen px-space-md sm:px-space-lg py-space-lg">
          {!isVerified && (
            <div className="mb-space-md rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs sm:text-sm text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start sm:items-center gap-2.5">
                <span className="inline-block w-2 h-2 rounded-full bg-amber-500 mt-1.5 sm:mt-0 shrink-0" />
                <p>
                  <strong className="font-bold">Menunggu Verifikasi Super Admin:</strong>{" "}
                  Anda sudah dapat menyiapkan paket wisata dan jadwal keberangkatan. Etalase publik akan tampil di marketplace setelah akun diverifikasi.
                </p>
              </div>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
