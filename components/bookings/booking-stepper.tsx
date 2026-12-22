"use client";

import { MaterialIcon } from "@/components/ui/icon";

interface BookingStepperProps {
  currentStep: 1 | 2 | 3;
}

const STEPS: Array<{ step: 1 | 2 | 3; title: string; subtitle: string }> = [
  {
    step: 1,
    title: "1. Isi Data",
    subtitle: "Kontak & peserta",
  },
  {
    step: 2,
    title: "2. Pembayaran",
    subtitle: "QRIS / Virtual Account",
  },
  {
    step: 3,
    title: "3. E-Tiket Terbit",
    subtitle: "Siap berangkat",
  },
];

export function BookingStepper({ currentStep }: BookingStepperProps) {
  return (
    <div className="w-full bg-surface-container-lowest border-b border-outline-variant/20 shadow-[0_1px_3px_rgba(15,23,42,0.04)] print:hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 py-3.5">
        <ol className="flex items-center justify-between sm:justify-center gap-2 sm:gap-6">
          {STEPS.map((item, idx) => {
            const isCompleted = item.step < currentStep;
            const isActive = item.step === currentStep;
            return (
              <li key={item.step} className="flex items-center gap-2 sm:gap-4">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
                      isCompleted
                        ? "bg-emerald-600 text-white"
                        : isActive
                          ? "bg-primary text-on-primary ring-4 ring-primary/15"
                          : "bg-surface-container-high text-on-surface-variant"
                    }`}
                  >
                    {isCompleted ? (
                      <MaterialIcon name="check" className="text-[16px]" />
                    ) : (
                      item.step
                    )}
                  </span>
                  <div className="flex flex-col">
                    <span
                      className={`text-xs sm:text-sm font-bold leading-tight ${
                        isActive
                          ? "text-primary"
                          : isCompleted
                            ? "text-on-surface"
                            : "text-outline"
                      }`}
                    >
                      {item.title}
                    </span>
                    <span className="hidden md:block text-[11px] text-on-surface-variant">
                      {item.subtitle}
                    </span>
                  </div>
                </div>

                {idx < STEPS.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`w-6 sm:w-12 h-0.5 rounded-full ${
                      isCompleted ? "bg-emerald-500" : "bg-outline-variant/50"
                    }`}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
