"use client";

import { useState } from "react";
import { MaterialIcon } from "@/components/ui/icon";
import { BookingRetrieveModal } from "@/components/marketplace/booking-retrieve-modal";

interface RetrieveBookingTriggerProps {
  label?: string;
  className?: string;
}

export function RetrieveBookingTrigger({
  label = "Cek Pesanan",
  className = "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-body-semibold text-xs transition-colors cursor-pointer font-bold",
}: RetrieveBookingTriggerProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className}
      >
        <MaterialIcon name="confirmation_number" className="text-sm text-primary" />
        <span>{label}</span>
      </button>
      <BookingRetrieveModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
