"use client";

import { useState, useEffect, useRef } from "react";
import { MaterialIcon } from "@/components/ui/icon";

interface CountdownTimerProps {
  initialSeconds?: number;
  maxSeconds?: number;
  expiresAt?: string | null;
  forceExpired?: boolean;
  variant?: "inline" | "card";
  onExpire?: () => void;
}

function computeRemaining(expiresAt: string | null | undefined, fallbackSeconds: number): number {
  if (!expiresAt) return fallbackSeconds;
  const parsed = new Date(expiresAt).getTime();
  if (Number.isNaN(parsed)) return fallbackSeconds;
  return Math.max(0, Math.floor((parsed - Date.now()) / 1000));
}

function formatClockText(seconds: number, showExpiredLabel: boolean): string {
  if (seconds <= 0) {
    return showExpiredLabel ? "00:00 (Expired)" : "00:00";
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins < 10 ? "0" + mins : mins}:${secs < 10 ? "0" + secs : secs}`;
}

export function CountdownTimer({
  initialSeconds = 20 * 60,
  maxSeconds = 20 * 60,
  expiresAt = null,
  forceExpired = false,
  variant = "inline",
  onExpire,
}: CountdownTimerProps) {
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    forceExpired ? 0 : computeRemaining(expiresAt, initialSeconds)
  );
  const expiredNotifiedRef = useRef(false);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    if (forceExpired) {
      setSecondsLeft(0);
      return;
    }
    setSecondsLeft(computeRemaining(expiresAt, initialSeconds));
    expiredNotifiedRef.current = false;
  }, [expiresAt, initialSeconds, forceExpired]);

  useEffect(() => {
    if (forceExpired) return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        const next = expiresAt
          ? computeRemaining(expiresAt, 0)
          : Math.max(0, prev - 1);
        if (next <= 0) {
          clearInterval(timer);
          if (!expiredNotifiedRef.current) {
            expiredNotifiedRef.current = true;
            onExpireRef.current?.();
          }
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [expiresAt, forceExpired]);

  if (variant === "inline") {
    return (
      <strong id="lock-timer" className="text-secondary font-bold font-mono">
        {formatClockText(secondsLeft, false)}
      </strong>
    );
  }

  const progressPercent = Math.max(
    0,
    Math.min(100, (secondsLeft / Math.max(1, maxSeconds)) * 100)
  );

  return (
    <div className="bg-secondary-fixed/40 p-space-sm lg:p-space-md rounded-xl flex flex-col justify-center min-w-[280px]">
      <div className="flex items-center justify-between gap-space-md mb-1">
        <div className="flex items-center gap-space-xs text-secondary font-bold">
          <MaterialIcon name="timer" className="text-[18px]" />
          <span className="font-caption text-caption uppercase tracking-wider">
            Sisa Waktu
          </span>
        </div>
        <span className="font-title-md text-title-md font-bold text-secondary tracking-widest font-mono">
          {formatClockText(secondsLeft, true)}
        </span>
      </div>
      <div className="w-full bg-surface-container rounded-full h-2 overflow-hidden mb-1">
        <div
          className="bg-secondary-container h-full rounded-full transition-all duration-1000"
          style={{ width: `${progressPercent}%` }}
        />
      </div>
      <p className="font-caption text-caption text-on-secondary-fixed-variant leading-tight">
        Kursi Anda terkunci sementara. Segera selesaikan pembayaran.
      </p>
    </div>
  );
}
