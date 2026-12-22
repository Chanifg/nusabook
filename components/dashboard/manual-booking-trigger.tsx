"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MaterialIcon } from "@/components/ui/icon";
import { ManualBookingModal } from "@/components/dashboard/ManualBookingModal";

interface ManualBookingTriggerProps {
  agentId?: string;
  schedules?: any[];
}

export function ManualBookingTrigger({
  agentId,
  schedules = [],
}: ManualBookingTriggerProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary hover:bg-primary-container text-on-primary font-body-semibold text-body-semibold transition-all shadow-sm cursor-pointer"
      >
        <MaterialIcon name="add_circle" className="text-lg" />
        Catat Booking Manual
      </button>

      <ManualBookingModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        agentId={agentId}
        schedules={schedules}
        onSuccess={() => {
          setIsOpen(false);
          router.refresh();
        }}
      />
    </>
  );
}
