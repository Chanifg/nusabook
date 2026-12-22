"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { useRouter, useSearchParams, useParams } from "next/navigation";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/icon";
import { createClient } from "@/lib/supabase/client";
import { buildCsWhatsappUrl } from "@/lib/config/site";
import {
  DEFAULT_DEMO_CUSTOMER,
  getCustomerSession,
  saveCustomerSession,
  getSavedTravelers,
  type CustomerProfileSession,
  type SavedTravelerItem,
} from "@/lib/customer-session";

interface PassengerInput {
  fullName: string;
  idCardNumber: string;
  gender: "MALE" | "FEMALE";
  dateOfBirth: string;
  emergencyContact: string;
  notes?: string;
}

function formatRupiah(amount: number): string {
  return "Rp " + amount.toLocaleString("id-ID");
}

export default function BookingPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const params = useParams();
  const slug = (params?.slug as string) || "pesona-merapi";
  const scheduleId = searchParams.get("scheduleId") || "sched-1";
  const initialPax = Math.max(1, Number(searchParams.get("pax") || 2));

  const [pax, setPax] = useState<number>(initialPax);
  const [isSelfPassenger, setIsSelfPassenger] = useState<boolean>(true);
  const [loggedCustomer, setLoggedCustomer] = useState<CustomerProfileSession | null>(null);
  const [savedTravelers, setSavedTravelers] = useState<SavedTravelerItem[]>([]);
  const [customerName, setCustomerName] = useState<string>("");
  const [customerEmail, setCustomerEmail] = useState<string>("");
  const [customerWhatsapp, setCustomerWhatsapp] = useState<string>("");

  const [pickupLocation, setPickupLocation] = useState<string>("stasiun");
  const [hotelDetails, setHotelDetails] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<string>("QRIS");

  const [countdownSeconds, setCountdownSeconds] = useState<number>(19 * 60 + 42);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [agreedToTerms, setAgreedToTerms] = useState<boolean>(false);
  const [scheduleUnavailableReason, setScheduleUnavailableReason] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);
  const [isPending, startTransition] = useTransition();

  const [tripTitle, setTripTitle] = useState<string>("Memuat paket wisata...");
  const [tripThumbnailUrl, setTripThumbnailUrl] = useState<string>("/images/trips/bromo-sunrise.jpg");
  const [pricePerPax, setPricePerPax] = useState<number>(250000);
  const [departureDateText, setDepartureDateText] = useState<string>("Sesuai Jadwal Pilihan");
  const [agentBusinessName, setAgentBusinessName] = useState<string>("Mitra Travel Nusabook");
  const [meetingPoint, setMeetingPoint] = useState<string>("");

  const [passengers, setPassengers] = useState<PassengerInput[]>(() =>
    Array.from({ length: initialPax }, () => ({
      fullName: "",
      idCardNumber: "",
      gender: "MALE",
      dateOfBirth: "",
      emergencyContact: "",
      notes: "",
    }))
  );

  // Load Customer Session & Saved Travelers for 1-Click Auto-Fill
  useEffect(() => {
    const session = getCustomerSession();
    const travelersList = getSavedTravelers();
    setSavedTravelers(travelersList);
    if (session) {
      setLoggedCustomer(session);
      setCustomerName((prev) => prev || session.fullName);
      setCustomerEmail((prev) => prev || session.email);
      setCustomerWhatsapp((prev) => prev || session.phoneNumber);
    }
  }, []);

  const handleApplyDemoCustomer = () => {
    if (process.env.NODE_ENV === "production") return;
    saveCustomerSession(DEFAULT_DEMO_CUSTOMER);
    const travelersList = getSavedTravelers();
    setLoggedCustomer(DEFAULT_DEMO_CUSTOMER);
    setSavedTravelers(travelersList);
    setCustomerName(DEFAULT_DEMO_CUSTOMER.fullName);
    setCustomerEmail(DEFAULT_DEMO_CUSTOMER.email);
    setCustomerWhatsapp(DEFAULT_DEMO_CUSTOMER.phoneNumber);
    if (travelersList.length > 0) {
      setPassengers((prev) =>
        prev.map((p, idx) => {
          const match = travelersList[idx];
          if (!match) return p;
          return {
            ...p,
            fullName: match.fullName,
            idCardNumber: match.idCardNumber,
            gender: match.gender,
            emergencyContact: match.emergencyContact,
            notes: match.specialNotes || "",
          };
        })
      );
    }
  };

  const handleApplySavedTraveler = (passengerIdx: number, traveler: SavedTravelerItem) => {
    setPassengers((prev) => {
      const updated = [...prev];
      updated[passengerIdx] = {
        ...updated[passengerIdx],
        fullName: traveler.fullName,
        idCardNumber: traveler.idCardNumber,
        gender: traveler.gender,
        emergencyContact: traveler.emergencyContact,
        notes: traveler.specialNotes || updated[passengerIdx].notes,
      };
      return updated;
    });
  };

  // Fetch real trip schedule & package details strictly from PostgreSQL
  useEffect(() => {
    let isMounted = true;
    async function fetchTripDetails() {
      try {
        const supabase = createClient();
        let query = (supabase.from("trip_schedules") as any)
          .select("*, tour_packages!inner(*, travel_agents!inner(*))")
          .is("deleted_at", null)
          .is("tour_packages.deleted_at", null);

        if (scheduleId && scheduleId !== "sched-1") {
          query = query.eq("id", scheduleId);
        } else {
          query = query
            .eq("tour_packages.travel_agents.slug", slug)
            .eq("status", "OPEN")
            .order("departure_date", { ascending: true })
            .limit(1);
        }

        const { data: scheduleData, error } = await query.maybeSingle();

        if (!error && scheduleData && isMounted) {
          const pkg = (scheduleData as any).tour_packages;
          const agent = pkg?.travel_agents;

          if (pkg?.title) {
            setTripTitle(pkg.title);
          }
          if (pkg?.thumbnail_url && !String(pkg.thumbnail_url).includes("unsplash.com")) {
            setTripThumbnailUrl(pkg.thumbnail_url);
          }
          if (pkg?.meeting_point) {
            setMeetingPoint(pkg.meeting_point);
          }
          if (agent?.business_name) {
            setAgentBusinessName(agent.business_name);
          }
          if (scheduleData.price_per_pax) {
            setPricePerPax(Number(scheduleData.price_per_pax));
          }
          const dbTotal = Number((scheduleData as any).total_quota || 0);
          const dbReserved = Number((scheduleData as any).reserved_quota || 0);
          const dbBooked = Number((scheduleData as any).booked_quota || 0);
          const dbRemaining = Math.max(0, dbTotal - dbReserved - dbBooked);
          const todayJakarta = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
          const depDateStr = String(scheduleData.departure_date || "").slice(0, 10);

          if ((scheduleData as any).status && (scheduleData as any).status !== "OPEN") {
            setScheduleUnavailableReason("Jadwal keberangkatan ini sudah ditutup atau penuh.");
          } else if (depDateStr && depDateStr < todayJakarta) {
            setScheduleUnavailableReason("Tanggal keberangkatan untuk jadwal ini sudah terlewat.");
          } else if (dbTotal > 0 && dbRemaining < pax) {
            setScheduleUnavailableReason(`Sisa kursi tidak mencukupi (tersedia ${dbRemaining} kursi).`);
          } else {
            setScheduleUnavailableReason(null);
          }

          if (scheduleData.departure_date) {
            const dateObj = new Date(scheduleData.departure_date);
            if (!isNaN(dateObj.getTime())) {
              setDepartureDateText(
                dateObj.toLocaleDateString("id-ID", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })
              );
            }
          }
          return;
        }
      } catch {
        // Handled below
      }

      if (isMounted) {
        setTripTitle("Jadwal Tidak Ditemukan");
        setScheduleUnavailableReason(
          "Jadwal keberangkatan tidak ditemukan di database atau sudah tidak aktif."
        );
      }
    }

    fetchTripDetails();
    return () => {
      isMounted = false;
    };
  }, [scheduleId, slug, pax]);

  // Adjust passengers list length if pax changes
  useEffect(() => {
    setPassengers((prev) => {
      const next = [...prev];
      if (pax > prev.length) {
        for (let i = prev.length; i < pax; i++) {
          next.push({
            fullName: "",
            idCardNumber: "",
            gender: "MALE",
            dateOfBirth: "",
            emergencyContact: "",
            notes: "",
          });
        }
      } else if (pax < prev.length) {
        next.splice(pax);
      }
      return next;
    });
  }, [pax]);

  // Sync self passenger name with passenger 0
  useEffect(() => {
    if (isSelfPassenger && passengers.length > 0) {
      setPassengers((prev) => {
        const next = [...prev];
        next[0] = { ...next[0], fullName: customerName };
        return next;
      });
    }
  }, [isSelfPassenger, customerName]);

  // Countdown timer
  useEffect(() => {
    const interval = setInterval(() => {
      setCountdownSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins < 10 ? "0" + mins : mins}:${secs < 10 ? "0" + secs : secs}`;
  };

  const handlePassengerChange = (index: number, field: keyof PassengerInput, value: string) => {
    setPassengers((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || isSubmitting || isPending) {
      return;
    }

    setErrorMsg(null);

    if (scheduleUnavailableReason) {
      setErrorMsg(scheduleUnavailableReason);
      return;
    }

    if (!customerName || !customerEmail || !customerWhatsapp) {
      setErrorMsg("Mohon lengkapi seluruh data kontak pemesan.");
      return;
    }

    const cleanPhone = customerWhatsapp.replace(/[\s-]/g, "");
    if (!/^(\+62|62|08)[0-9]{8,13}$/.test(cleanPhone)) {
      setErrorMsg("Nomor WhatsApp tidak valid. Gunakan format 08xx atau +62xx.");
      return;
    }

    for (let i = 0; i < passengers.length; i++) {
      if (!passengers[i].fullName.trim()) {
        setErrorMsg(`Nama lengkap peserta #${i + 1} wajib diisi.`);
        return;
      }
      if (passengers[i].idCardNumber && passengers[i].idCardNumber.trim()) {
        const cleanNik = passengers[i].idCardNumber.trim();
        if (!/^[0-9]{16}$/.test(cleanNik)) {
          setErrorMsg(`NIK peserta #${i + 1} harus 16 digit angka.`);
          return;
        }
      }
    }

    if (!agreedToTerms) {
      setErrorMsg(
        "Mohon setujui Syarat & Ketentuan, Kebijakan Privasi, dan Kebijakan Refund sebelum melanjutkan."
      );
      return;
    }

    const previewBase = pax * pricePerPax;
    const previewDiscountRate = pax >= 5 ? 0.1 : pax >= 3 ? 0.05 : 0;
    const previewTotal = previewBase - Math.round(previewBase * previewDiscountRate);
    if (paymentMethod === "QRIS" && previewTotal > 10_000_000) {
      setErrorMsg(
        "Nominal tagihan melebihi batas maksimal transaksi QRIS (Rp 10.000.000). Silakan pilih Virtual Account Bank."
      );
      return;
    }

    isSubmittingRef.current = true;
    setIsSubmitting(true);

    const paxSig = passengers.map((p) => `${p.fullName.trim()}:${p.idCardNumber.trim()}`).join("|");
    const payloadFingerprint = `${scheduleId}_${pax}_${paymentMethod}_${customerEmail.trim()}_${paxSig}`;
    const idemStorageKey = `nusabook_idem_${scheduleId}_${pax}`;
    const fpStorageKey = `${idemStorageKey}_fp`;
    let idempotencyKey = "";
    try {
      const savedFp = sessionStorage.getItem(fpStorageKey);
      const savedKey = sessionStorage.getItem(idemStorageKey);
      if (savedFp === payloadFingerprint && savedKey) {
        idempotencyKey = savedKey;
      } else {
        idempotencyKey =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        sessionStorage.setItem(idemStorageKey, idempotencyKey);
        sessionStorage.setItem(fpStorageKey, payloadFingerprint);
      }
    } catch {
      idempotencyKey = `idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }

    startTransition(async () => {
      try {
        const response = await fetch("/api/bookings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-idempotency-key": idempotencyKey,
          },
          body: JSON.stringify({
            scheduleId,
            customerId: loggedCustomer?.id || null,
            customerName,
            customerEmail,
            customerWhatsapp,
            pax,
            passengers,
            pickupLocation: pickupLocation === "hotel" ? `Hotel: ${hotelDetails}` : pickupLocation,
            paymentMethod,
            idempotencyKey,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          if (response.status >= 400 && response.status < 500) {
            try {
              sessionStorage.removeItem(idemStorageKey);
            } catch {
              // ignore storage error
            }
          }
          setErrorMsg(data.error || "Gagal memproses reservasi.");
          isSubmittingRef.current = false;
          setIsSubmitting(false);
          return;
        }

        router.push(data.redirectUrl || `/bookings/${data.bookingCode}/payment`);
      } catch {
        setErrorMsg("Terjadi gangguan koneksi. Silakan coba kembali.");
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    });
  };

  const baseSubtotal = pax * pricePerPax;
  const groupDiscountPercent = pax >= 5 ? 10 : pax >= 3 ? 5 : 0;
  const groupDiscountAmount = Math.round(baseSubtotal * (groupDiscountPercent / 100));
  const subtotal = baseSubtotal - groupDiscountAmount;

  useEffect(() => {
    if (subtotal > 10_000_000 && paymentMethod === "QRIS") {
      setPaymentMethod("BCAVA");
    }
  }, [subtotal, paymentMethod]);

  return (
    <div className="bg-background font-body-regular text-on-surface antialiased min-h-screen flex flex-col overflow-x-hidden">
      {/* HEADER */}
      <header className="fixed top-0 w-full z-50 bg-surface/85 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
        <div className="h-16 max-w-7xl mx-auto px-6 lg:px-12 flex items-center justify-between">
          <div className="flex items-center gap-space-md">
            <Link className="flex items-center gap-space-sm" href="/">
              <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center font-bold text-lg shadow-xs">N</div>
              <span className="font-headline-sm text-headline-sm text-primary tracking-tight font-bold">
                Nusabook
              </span>
            </Link>
          </div>

          <nav className="hidden lg:flex items-center gap-space-lg">
            <Link className="font-body-regular text-body-regular text-on-surface-variant hover:text-on-surface transition-colors" href="/explore">
              Jelajah Wisata
            </Link>
            <Link className="font-body-regular text-body-regular text-on-surface-variant hover:text-on-surface transition-colors" href={`/${slug}`}>
              Etalase Paket
            </Link>
            <span className="font-body-semibold text-body-semibold text-primary font-bold">
              Checkout & Reservasi
            </span>
          </nav>

          <div className="flex items-center gap-space-md">
            <div className="hidden sm:flex items-center gap-space-xs bg-surface-container-low px-space-sm py-1.5 rounded-full text-on-surface-variant">
              <MaterialIcon name="lock" className="text-[16px] text-primary" />
            </div>
            <div className="relative">
              <button
                className="w-9 h-9 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all"
                type="button"
              >
                <MaterialIcon name="notifications" className="text-[22px]" />
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-secondary-container" />
              </button>
            </div>
            <Link
              href={loggedCustomer ? "/account" : "/login"}
              className="flex items-center gap-space-sm pl-space-xs hover:opacity-90 transition-opacity"
            >
              <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-bold text-xs ring-2 ring-surface-container-high">
                {(loggedCustomer?.fullName || customerName || "W").charAt(0).toUpperCase()}
              </div>
              <div className="hidden md:flex flex-col text-left">
                <span className="font-body-semibold text-body-semibold text-on-surface leading-tight font-bold">
                  {loggedCustomer?.fullName || customerName || "Tamu Nusabook"}
                </span>
                <span className="font-caption text-caption text-outline truncate max-w-[140px]">
                  {agentBusinessName}
                </span>
              </div>
            </Link>
          </div>
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main className="w-full pt-16 bg-surface min-h-[calc(100vh-14rem)] flex-1 pb-20 lg:pb-0">
        <form onSubmit={handleSubmit} className="flex flex-col w-full">
          {/* Progress Stepper Tracker Bar */}
          <div className="w-full bg-surface-container-lowest shadow-[0_1px_3px_0_rgba(15,23,42,0.05)]">
            <div className="max-w-7xl mx-auto px-6 lg:px-12 py-space-md">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-space-sm items-center">
                {/* Step 1: Completed */}
                <div className="flex items-center gap-space-sm">
                  <div className="w-8 h-8 rounded-full bg-primary-fixed text-primary flex items-center justify-center shrink-0">
                    <MaterialIcon name="check" className="text-[18px] font-bold" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-caption text-caption text-outline">Langkah 1</span>
                    <span className="font-body-semibold text-body-semibold text-on-surface truncate font-bold">
                      Pilih Paket & Jadwal
                    </span>
                  </div>
                </div>

                {/* Step 2: Active */}
                <div className="flex items-center gap-space-sm">
                  <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary flex items-center justify-center shrink-0 shadow-md">
                    <span className="font-micro-badge text-micro-badge font-bold">02</span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-caption text-caption text-secondary-container font-semibold font-bold">
                      Sedang Aktif
                    </span>
                    <span className="font-body-semibold text-body-semibold text-primary truncate font-bold">
                      Data Pemesan & Manifes
                    </span>
                  </div>
                </div>

                {/* Step 3: Upcoming */}
                <div className="flex items-center gap-space-sm opacity-60">
                  <div className="w-8 h-8 rounded-full bg-surface-container-high text-on-surface-variant flex items-center justify-center shrink-0">
                    <span className="font-micro-badge text-micro-badge font-bold">03</span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-caption text-caption text-outline">Langkah 3</span>
                    <span className="font-body-regular text-body-regular text-on-surface truncate">
                      Pembayaran
                    </span>
                  </div>
                </div>

                {/* Step 4: Upcoming */}
                <div className="flex items-center gap-space-sm opacity-60">
                  <div className="w-8 h-8 rounded-full bg-surface-container-high text-on-surface-variant flex items-center justify-center shrink-0">
                    <span className="font-micro-badge text-micro-badge font-bold">04</span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-caption text-caption text-outline">Langkah 4</span>
                    <span className="font-body-regular text-body-regular text-on-surface truncate">
                      E-Tiket & Konfirmasi
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Pessimistic Slot-Lock Urgency Countdown Banner */}
          <div className="w-full bg-[#fffbeb] border-b border-[#fef3c7] py-2.5 px-6 lg:px-12 text-[#92400e] text-caption font-body-semibold">
            <div className="max-w-7xl mx-auto flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MaterialIcon name="timer" className="text-[18px] text-secondary animate-pulse" />
                <span>
                  Sisa Waktu Kunci Kuota Kursi:{" "}
                  <strong id="lock-timer" className="text-secondary font-bold font-mono">
                    {formatTimer(countdownSeconds)}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* Error Banner */}
          {(errorMsg || scheduleUnavailableReason) && (
            <div className="max-w-7xl mx-auto px-6 lg:px-12 pt-6 w-full">
              <div className="p-4 rounded-xl bg-error-container text-on-error-container text-body-semibold flex items-center gap-2">
                <MaterialIcon name="error" className="text-[20px]" />
                <span>{errorMsg || scheduleUnavailableReason}</span>
              </div>
            </div>
          )}

          {/* Main Content Layout (Desktop 65% Left / 35% Right) */}
          <div className="max-w-7xl mx-auto px-6 lg:px-12 py-space-xl w-full">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-xl items-start">
              {/* LEFT COLUMN: Forms, Passengers Manifest, Pickups & Payment */}
              <div className="lg:col-span-8 flex flex-col gap-space-xl">
                {/* Banner Integrasi Akun Pelanggan (Guest vs Logged-In Auto-Fill) */}
                <div className="bg-surface-container-lowest rounded-xl p-space-md border border-primary/25 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  {loggedCustomer ? (
                    <>
                      <div className="flex items-start sm:items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-primary text-on-primary flex items-center justify-center font-bold text-sm shrink-0">
                          {loggedCustomer.fullName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-primary">
                              Terhubung dengan Akun Wisatawan: {loggedCustomer.fullName}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                              Auto-Fill Aktif
                            </span>
                          </div>
                          <p className="text-xs text-on-surface-variant mt-0.5">
                            E-Tiket resmi akan otomatis tersimpan di menu{" "}
                            <Link href="/account" className="font-bold text-primary underline">
                              Pesanan &amp; E-Tiket Saya
                            </Link>.
                          </p>
                        </div>
                      </div>
                      <Link
                        href="/account"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary text-xs font-bold shrink-0"
                      >
                        <MaterialIcon name="manage_accounts" className="text-sm" />
                        <span>Buka Portal Akun</span>
                      </Link>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start sm:items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          <MaterialIcon name="person_check" className="text-xl" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-on-surface block">
                            Punya Akun Wisatawan NusaBook? (Guest Checkout Tetap Tersedia)
                          </span>
                          <p className="text-xs text-on-surface-variant">
                            Masuk untuk mengisi kontak &amp; 16 digit NIK dari <strong>Penumpang Tersimpan</strong> dalam 1 klik.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {process.env.NODE_ENV !== "production" && (
                          <button
                            type="button"
                            onClick={handleApplyDemoCustomer}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-secondary-fixed/50 hover:bg-secondary-fixed text-secondary text-xs font-bold cursor-pointer"
                          >
                            <MaterialIcon name="bolt" className="text-sm" />
                            <span>Auto-Fill Akun Pelanggan</span>
                          </button>
                        )}
                        <Link
                          href={`/login?role=customer&redirect=${encodeURIComponent(`/${slug}/booking?scheduleId=${scheduleId}&pax=${pax}`)}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-bold"
                        >
                          <span>Masuk Akun</span>
                        </Link>
                      </div>
                    </>
                  )}
                </div>

                {/* Section A: Data Pemesan (Kontak Utama) */}
                <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm">
                  <div className="flex items-start justify-between pb-space-md mb-space-md bg-surface-container-low/40 -mx-space-lg -mt-space-lg p-space-lg rounded-t-xl">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-space-xs">
                        <MaterialIcon name="person_pin" className="text-primary text-[20px]" />
                        <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                          Data Pemesan (Kontak Utama)
                        </h2>
                      </div>
                      <p className="font-caption text-caption text-outline">
                        Kontak utama untuk koordinasi
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-space-sm mb-space-lg bg-surface-container-low p-space-sm rounded-lg">
                    <input
                      checked={isSelfPassenger}
                      onChange={(e) => setIsSelfPassenger(e.target.checked)}
                      className="w-4 h-4 text-primary rounded focus:ring-primary accent-primary cursor-pointer"
                      id="is-passenger"
                      type="checkbox"
                    />
                    <label className="font-body-regular text-body-regular text-on-surface cursor-pointer select-none" htmlFor="is-passenger">
                      Saya juga salah satu peserta yang ikut berangkat ke lokasi wisata
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                    {/* Full Name */}
                    <div className="flex flex-col gap-space-xs md:col-span-2">
                      <label className="font-body-semibold text-body-semibold text-on-surface font-bold">
                        Nama Lengkap <span className="text-error">*</span>{" "}
                        <span className="font-caption text-caption text-outline">(Sesuai KTP / Paspor)</span>
                      </label>
                      <input
                        className="w-full px-space-md py-space-sm rounded-lg bg-surface font-body-regular text-on-surface focus:outline-none focus:bg-surface-container-lowest shadow-inner border border-surface-container-high"
                        placeholder="Masukkan nama lengkap pemesan"
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        required
                      />
                    </div>

                    {/* Email */}
                    <div className="flex flex-col gap-space-xs">
                      <label className="font-body-semibold text-body-semibold text-on-surface font-bold">
                        Email Aktif <span className="text-error">*</span>{" "}
                        <span className="font-caption text-caption text-outline">(Pengiriman Invoice & E-Ticket PDF)</span>
                      </label>
                      <input
                        className="w-full px-space-md py-space-sm rounded-lg bg-surface font-body-regular text-on-surface focus:outline-none focus:bg-surface-container-lowest shadow-inner border border-surface-container-high"
                        placeholder="contoh@domain.com"
                        type="email"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        required
                      />
                    </div>

                    {/* WhatsApp */}
                    <div className="flex flex-col gap-space-xs">
                      <div className="flex items-center justify-between">
                        <label className="font-body-semibold text-body-semibold text-on-surface font-bold">
                          Nomor WhatsApp <span className="text-error">*</span>
                        </label>
                        <span className="inline-flex items-center gap-0.5 text-[#059669] font-caption text-caption font-semibold font-bold">
                          <MaterialIcon name="check_circle" className="text-[14px]" /> Nomor Aktif
                        </span>
                      </div>
                      <div className="relative flex items-center">
                        <input
                          className="w-full px-space-md py-space-sm rounded-lg bg-surface font-body-regular text-on-surface focus:outline-none focus:bg-surface-container-lowest shadow-inner border border-surface-container-high"
                          placeholder="+62 812 3456 7890"
                          type="tel"
                          value={customerWhatsapp}
                          onChange={(e) => setCustomerWhatsapp(e.target.value)}
                          required
                        />
                        <span className="absolute right-3 material-symbols-outlined text-[18px] text-outline pointer-events-none">
                          check
                        </span>
                      </div>
                      <span className="font-caption text-caption text-outline">
                        Untuk koordinasi grup WhatsApp tour leader H-1 jam 19:00 WIB
                      </span>
                    </div>
                  </div>
                </div>

                {/* Section B: Manifes Penumpang Terstandarisasi TNBTS / KSOP */}
                <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xs pb-space-md mb-space-md">
                    <div>
                      <div className="flex items-center gap-space-xs">
                        <MaterialIcon name="badge" className="text-primary text-[20px]" />
                        <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                          Manifes Penumpang Resmi
                        </h2>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-space-xs px-2.5 py-1 rounded-full bg-primary-fixed text-primary font-micro-badge text-micro-badge uppercase tracking-wider font-bold">
                      {pax} Peserta
                    </span>
                  </div>

                  {/* UU PDP & AES-256 Compliance Banner */}
                  <div className="flex items-start gap-space-sm p-space-md rounded-xl bg-surface-container-low mb-space-lg">
                    <MaterialIcon name="verified_user" className="text-primary text-[22px] shrink-0 mt-0.5" />
                    <p className="font-caption text-caption text-on-surface-variant leading-relaxed">
                      Data Anda aman dan hanya digunakan untuk keperluan perjalanan.
                    </p>
                  </div>

                  <div className="space-y-space-lg">
                    {passengers.map((passenger, idx) => (
                      <div key={idx} className="bg-surface-container-low/60 rounded-xl p-space-md shadow-sm border border-surface-container">
                        <div className="flex flex-wrap items-center justify-between gap-space-sm mb-space-md pb-space-sm bg-surface-container-high/50 -mx-space-md -mt-space-md p-space-md rounded-t-xl">
                          <div className="flex items-center gap-space-xs">
                            <span className="w-6 h-6 rounded-full bg-primary text-on-primary flex items-center justify-center font-micro-badge text-micro-badge font-bold">
                              {idx + 1}
                            </span>
                            <span className="font-body-semibold text-body-semibold text-on-surface font-bold">
                              Peserta {idx + 1} {idx === 0 ? "(Pemesan Utama)" : ""}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-surface-container-highest text-primary font-caption text-caption font-semibold font-bold">
                              Dewasa
                            </span>
                          </div>
                          <div className="flex items-center gap-space-xs">
                            <span className="font-caption text-caption text-outline">Kewarganegaraan:</span>
                            <span className="font-body-semibold text-body-semibold text-on-surface font-bold">
                              WNI (KTP)
                            </span>
                          </div>
                        </div>

                        {/* 1-Click Auto-Fill from Saved Travelers */}
                        {savedTravelers.length > 0 && (
                          <div className="mb-space-md p-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/30 flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[11px] font-bold text-on-surface-variant flex items-center gap-1">
                              <MaterialIcon name="groups" className="text-sm text-primary" />
                              <span>Isi Cepat dari Penumpang Tersimpan:</span>
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {savedTravelers.map((trv) => (
                                <button
                                  key={trv.id}
                                  type="button"
                                  onClick={() => handleApplySavedTraveler(idx, trv)}
                                  className="px-2.5 py-1 rounded-full bg-primary/10 hover:bg-primary text-primary hover:text-on-primary text-[11px] font-bold transition-colors cursor-pointer"
                                >
                                  + {trv.fullName}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
                          {/* Name */}
                          <div className="flex flex-col gap-space-xs">
                            <label className="font-body-semibold text-body-semibold text-on-surface font-bold">
                              Nama Lengkap Sesuai KTP <span className="text-error">*</span>
                            </label>
                            <input
                              className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-lowest font-body-regular text-on-surface shadow-sm focus:outline-none focus:ring-1 focus:ring-primary border border-surface-container-high"
                              type="text"
                              value={passenger.fullName}
                              onChange={(e) => handlePassengerChange(idx, "fullName", e.target.value)}
                              placeholder={`Nama lengkap peserta ${idx + 1}`}
                              required
                            />
                          </div>

                          {/* Identity Type & NIK */}
                          <div className="flex flex-col gap-space-xs">
                            <label className="font-body-semibold text-body-semibold text-on-surface font-bold">
                              Nomor Induk Kependudukan (NIK 16 Digit) <span className="text-error">*</span>
                            </label>
                            <div className="flex gap-space-xs">
                              <span className="inline-flex items-center px-space-sm bg-surface-container-highest font-caption text-caption font-bold text-on-surface-variant rounded-lg">
                                KTP
                              </span>
                              <input
                                className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-lowest font-body-regular text-on-surface font-mono shadow-sm focus:outline-none focus:ring-1 focus:ring-primary border border-surface-container-high"
                                maxLength={16}
                                type="text"
                                value={passenger.idCardNumber}
                                onChange={(e) => handlePassengerChange(idx, "idCardNumber", e.target.value)}
                                placeholder="16 digit NIK"
                              />
                            </div>
                          </div>

                          {/* Gender */}
                          <div className="flex flex-col gap-space-xs">
                            <label className="font-body-semibold text-body-semibold text-on-surface font-bold">
                              Jenis Kelamin <span className="text-error">*</span>
                            </label>
                            <div className="grid grid-cols-2 gap-space-xs">
                              <button
                                type="button"
                                onClick={() => handlePassengerChange(idx, "gender", "MALE")}
                                className={`py-space-sm px-space-sm rounded-lg font-body-semibold text-body-semibold flex items-center justify-center gap-1 transition-all ${
                                  passenger.gender === "MALE"
                                    ? "bg-primary-container text-on-primary shadow-sm"
                                    : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container"
                                }`}
                              >
                                <MaterialIcon name="male" className="text-[16px]" />
                                <span>Laki-laki</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePassengerChange(idx, "gender", "FEMALE")}
                                className={`py-space-sm px-space-sm rounded-lg font-body-semibold text-body-semibold flex items-center justify-center gap-1 transition-all ${
                                  passenger.gender === "FEMALE"
                                    ? "bg-primary-container text-on-primary shadow-sm"
                                    : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container"
                                }`}
                              >
                                <MaterialIcon name="female" className="text-[16px]" />
                                <span>Perempuan</span>
                              </button>
                            </div>
                          </div>

                          {/* DOB */}
                          <div className="flex flex-col gap-space-xs">
                            <label className="font-body-semibold text-body-semibold text-on-surface font-bold">
                              Tanggal Lahir <span className="text-error">*</span>
                            </label>
                            <input
                              className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-lowest font-body-regular text-on-surface shadow-sm focus:outline-none focus:ring-1 focus:ring-primary border border-surface-container-high"
                              type="text"
                              value={passenger.dateOfBirth}
                              onChange={(e) => handlePassengerChange(idx, "dateOfBirth", e.target.value)}
                              placeholder="Contoh: 15 September 1995"
                            />
                          </div>

                          {/* Emergency Contact */}
                          <div className="flex flex-col gap-space-xs md:col-span-2">
                            <label className="font-body-semibold text-body-semibold text-on-surface font-bold">
                              Kontak Darurat (Nama, Hubungan & No. WhatsApp) <span className="text-error">*</span>
                            </label>
                            <input
                              className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-lowest font-body-regular text-on-surface shadow-sm focus:outline-none focus:ring-1 focus:ring-primary border border-surface-container-high"
                              type="text"
                              value={passenger.emergencyContact}
                              onChange={(e) => handlePassengerChange(idx, "emergencyContact", e.target.value)}
                              placeholder="Contoh: Bambang Sudibyo (Ayah) - 08119876543"
                            />
                          </div>

                          {/* Medical Notes */}
                          <div className="flex flex-col gap-space-xs md:col-span-2">
                            <label className="font-body-semibold text-body-semibold text-on-surface">
                              Catatan Medis Khusus / Alergi Dingin (Opsional)
                            </label>
                            <input
                              className="w-full px-space-md py-space-sm rounded-lg bg-surface-container-lowest font-body-regular text-on-surface shadow-sm focus:outline-none focus:ring-1 focus:ring-primary border border-surface-container-high"
                              type="text"
                              value={passenger.notes || ""}
                              onChange={(e) => handlePassengerChange(idx, "notes", e.target.value)}
                              placeholder="Misal: Riwayat asma, ukuran jaket L"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Section C: Titik Penjemputan Fleksibel & Logistik Area Malang */}
                <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm">
                  <div className="flex items-center gap-space-xs mb-space-sm">
                    <MaterialIcon name="pin_drop" className="text-primary text-[20px]" />
                    <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                      Titik Penjemputan Fleksibel (Malang Area)
                    </h2>
                  </div>
                  <p className="font-caption text-caption text-outline mb-space-md">
                    Penjemputan akan disesuaikan dengan jadwal Anda.
                  </p>
                  <div className="space-y-space-sm">
                    {/* Option 1: Stasiun Malang */}
                    <label
                      onClick={() => setPickupLocation("stasiun")}
                      className={`relative flex items-start gap-space-md p-space-md rounded-xl cursor-pointer transition-all border ${
                        pickupLocation === "stasiun"
                          ? "bg-surface-container-low border-primary"
                          : "bg-surface-container hover:bg-surface-container-low border-transparent"
                      }`}
                    >
                      <input
                        checked={pickupLocation === "stasiun"}
                        onChange={() => setPickupLocation("stasiun")}
                        className="mt-1 w-4 h-4 text-primary accent-primary cursor-pointer"
                        name="pickup-location"
                        type="radio"
                        value="stasiun"
                      />
                      <div className="flex flex-col gap-1 w-full">
                        <div className="flex flex-wrap items-center justify-between gap-space-xs">
                          <span className="font-body-semibold text-body-semibold text-on-surface font-bold">
                            Stasiun Kereta Api Malang Kota Baru (Pintu Timur)
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-primary font-caption text-caption font-semibold font-bold">
                            Jemput: 00:15 WIB
                          </span>
                        </div>
                        <p className="font-caption text-caption text-on-surface-variant">
                          Titik kumpul di depan Indomaret, pintu timur stasiun.
                        </p>
                      </div>
                    </label>

                    {/* Option 2: Hotel Area Malang */}
                    <label
                      onClick={() => setPickupLocation("hotel")}
                      className={`relative flex items-start gap-space-md p-space-md rounded-xl cursor-pointer transition-all border ${
                        pickupLocation === "hotel"
                          ? "bg-surface-container-low border-primary"
                          : "bg-surface-container hover:bg-surface-container-low border-transparent"
                      }`}
                    >
                      <input
                        checked={pickupLocation === "hotel"}
                        onChange={() => setPickupLocation("hotel")}
                        className="mt-1 w-4 h-4 text-primary accent-primary cursor-pointer"
                        name="pickup-location"
                        type="radio"
                        value="hotel"
                      />
                      <div className="flex flex-col gap-space-xs w-full">
                        <div className="flex flex-wrap items-center justify-between gap-space-xs">
                          <span className="font-body-semibold text-body-semibold text-on-surface font-bold">
                            Hotel / Penginapan Pribadi (Area Kota Malang)
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-caption text-caption font-bold">
                            Radius Bebas 5 KM
                          </span>
                        </div>
                        <p className="font-caption text-caption text-outline">
                          Driver akan menjemput di lobi hotel Anda.
                        </p>
                        {pickupLocation === "hotel" && (
                          <input
                            className="mt-1 w-full px-space-md py-space-sm rounded-lg bg-surface font-body-regular text-body-regular text-on-surface focus:outline-none border border-surface-container-high"
                            placeholder="Masukkan Nama Hotel & Nomor Kamar (Contoh: Whiz Prime Hotel Jl. Basuki Rahmat)"
                            type="text"
                            value={hotelDetails}
                            onChange={(e) => setHotelDetails(e.target.value)}
                          />
                        )}
                      </div>
                    </label>

                    {/* Option 3: Terminal Arjosari */}
                    <label
                      onClick={() => setPickupLocation("terminal")}
                      className={`relative flex items-start gap-space-md p-space-md rounded-xl cursor-pointer transition-all border ${
                        pickupLocation === "terminal"
                          ? "bg-surface-container-low border-primary"
                          : "bg-surface-container hover:bg-surface-container-low border-transparent"
                      }`}
                    >
                      <input
                        checked={pickupLocation === "terminal"}
                        onChange={() => setPickupLocation("terminal")}
                        className="mt-1 w-4 h-4 text-primary accent-primary cursor-pointer"
                        name="pickup-location"
                        type="radio"
                        value="terminal"
                      />
                      <div className="flex flex-col gap-1 w-full">
                        <div className="flex flex-wrap items-center justify-between gap-space-xs">
                          <span className="font-body-semibold text-body-semibold text-on-surface font-bold">
                            Terminal Arjosari Malang (Lobi Kedatangan Bus AKAP)
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-caption text-caption font-bold">
                            Jemput: 00:30 WIB
                          </span>
                        </div>
                        <p className="font-caption text-caption text-outline">
                          Kumpul di ruang tunggu utama, samping Pos Polisi.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Section D: Metode Pembayaran Terintegrasi Escrow */}
                <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm">
                  <div className="flex items-center gap-space-xs mb-space-xs">
                    <MaterialIcon name="account_balance_wallet" className="text-primary text-[20px]" />
                    <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                      Metode Pembayaran
                    </h2>
                  </div>

                  <div className="space-y-space-sm">
                    {/* Option 1: Virtual Account */}
                    {/* Option 1: QRIS Instan */}
                    <div
                      onClick={() => {
                        if (subtotal <= 10_000_000) setPaymentMethod("QRIS");
                      }}
                      className={`p-space-md rounded-xl transition-all border ${
                        subtotal > 10_000_000
                          ? "bg-surface-container-low border-amber-200 opacity-75 cursor-not-allowed"
                          : paymentMethod === "QRIS"
                            ? "bg-surface-container-low border-primary cursor-pointer"
                            : "bg-surface-container hover:bg-surface-container-low border-transparent cursor-pointer"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-space-md">
                          <input
                            checked={paymentMethod === "QRIS"}
                            disabled={subtotal > 10_000_000}
                            onChange={() => setPaymentMethod("QRIS")}
                            className="w-4 h-4 text-primary accent-primary cursor-pointer disabled:cursor-not-allowed"
                            id="pay-qris"
                            name="payment-method"
                            type="radio"
                          />
                          <label
                            className={subtotal > 10_000_000 ? "cursor-not-allowed" : "cursor-pointer"}
                            htmlFor="pay-qris"
                          >
                            <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                              QRIS Nasional (Instan)
                            </span>
                            <span className="font-caption text-caption text-outline">
                              {subtotal > 10_000_000
                                ? "Tidak tersedia untuk nominal di atas Rp 10.000.000. Gunakan Virtual Account Bank."
                                : "Scan pakai e-wallet atau mobile banking (maks. Rp 10.000.000)"}
                            </span>
                          </label>
                        </div>
                        <span className="font-micro-badge text-micro-badge font-bold px-2 py-0.5 rounded bg-primary-fixed text-primary uppercase shrink-0">
                          Rekomendasi
                        </span>
                      </div>
                    </div>

                    {/* Option 2: Virtual Account Bank (BCA / Mandiri / BNI / BRI) */}
                    <div
                      onClick={() => {
                        if (!["BCAVA", "MANDIRIVA", "BNIVA", "BRIVA"].includes(paymentMethod)) {
                          setPaymentMethod("BCAVA");
                        }
                      }}
                      className={`p-space-md rounded-xl cursor-pointer transition-all border ${
                        ["BCAVA", "MANDIRIVA", "BNIVA", "BRIVA"].includes(paymentMethod)
                          ? "bg-surface-container-low border-primary"
                          : "bg-surface-container hover:bg-surface-container-low border-transparent"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-space-md">
                          <input
                            checked={["BCAVA", "MANDIRIVA", "BNIVA", "BRIVA"].includes(paymentMethod)}
                            onChange={() => setPaymentMethod("BCAVA")}
                            className="w-4 h-4 text-primary accent-primary cursor-pointer"
                            id="pay-va"
                            name="payment-method"
                            type="radio"
                          />
                          <label className="cursor-pointer" htmlFor="pay-va">
                            <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                              Virtual Account Bank (Otomatis)
                            </span>
                            <span className="font-caption text-caption text-outline">
                              Pilih bank penerbit Virtual Account
                            </span>
                          </label>
                        </div>
                        <MaterialIcon name="account_balance" className="text-[20px] text-outline shrink-0" />
                      </div>
                      <div className="mt-space-md pl-7 grid grid-cols-2 sm:grid-cols-4 gap-space-xs">
                        {[
                          { id: "BCAVA", label: "BCA VA" },
                          { id: "MANDIRIVA", label: "MANDIRI" },
                          { id: "BNIVA", label: "BNI VA" },
                          { id: "BRIVA", label: "BRI VA" },
                        ].map((bank) => (
                          <button
                            key={bank.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPaymentMethod(bank.id);
                            }}
                            className={`p-2 rounded-lg text-center font-caption text-caption font-bold shadow-xs cursor-pointer border transition-colors ${
                              paymentMethod === bank.id
                                ? "bg-primary text-on-primary border-primary"
                                : "bg-surface-container-lowest text-primary border-transparent hover:border-primary/40"
                            }`}
                          >
                            {bank.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: Sticky Booking Summary, Price Breakdown & CTA Button */}
              <div className="lg:col-span-4 sticky top-24 flex flex-col gap-space-lg">
                {/* Summary Card */}
                <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm">
                  <h3 className="font-headline-sm text-headline-sm text-on-surface pb-space-sm mb-space-md bg-surface-container-low/50 -mx-space-lg -mt-space-lg p-space-lg rounded-t-xl font-bold">
                    Ringkasan Pesanan
                  </h3>

                  {/* Trip Thumbnail Info */}
                  <div className="flex gap-space-md mb-space-md">
                    <img
                      className="w-20 h-20 rounded-xl object-cover shrink-0 shadow-xs"
                      alt={tripTitle}
                      src={tripThumbnailUrl}
                      onError={(e) => {
                        if (!e.currentTarget.dataset.fallbackApplied) {
                          e.currentTarget.dataset.fallbackApplied = "1";
                          e.currentTarget.src = "/images/trips/bromo-sunrise.jpg";
                        }
                      }}
                    />
                    <div className="flex flex-col justify-center min-w-0">
                      <h4 className="font-body-semibold text-body-semibold text-on-surface leading-snug truncate font-bold">
                        {tripTitle}
                      </h4>
                      <div className="flex items-center gap-1 mt-1">
                        <MaterialIcon name="verified" className="text-[14px] text-primary" />
                        <span className="font-caption text-caption text-outline truncate">{agentBusinessName}</span>
                      </div>
                    </div>
                  </div>

                  {/* Trip Quick Specs */}
                  <div className="space-y-space-xs p-space-sm bg-surface-container-low rounded-xl mb-space-md font-caption text-caption">
                    <div className="flex items-center justify-between">
                      <span className="text-outline flex items-center gap-1">
                        <MaterialIcon name="calendar_today" className="text-[16px]" /> Tanggal Trip
                      </span>
                      <span className="font-body-semibold text-on-surface font-bold">{departureDateText}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-outline flex items-center gap-1">
                        <MaterialIcon name="schedule" className="text-[16px]" /> Waktu Keberangkatan
                      </span>
                      <span className="font-body-semibold text-on-surface font-bold">Pagi (Sesuai Jadwal)</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-outline flex items-center gap-1">
                        <MaterialIcon name="group" className="text-[16px]" /> Jumlah Peserta
                      </span>
                      <span className="font-body-semibold text-primary font-bold">{pax} Pax (Terkunci)</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-outline flex items-center gap-1">
                        <MaterialIcon name="location_on" className="text-[16px]" /> Titik Jemput
                      </span>
                      <span className="font-body-semibold text-on-surface truncate ml-2 font-bold">
                        {pickupLocation === "stasiun"
                          ? (meetingPoint || "Stasiun / Titik Kumpul Agen")
                          : pickupLocation === "hotel"
                          ? "Hotel (Area Kota)"
                          : "Terminal / Pool Agen"}
                      </span>
                    </div>
                  </div>

                  {/* Transparent Price Breakdown */}
                  <div className="pt-space-sm mb-space-md space-y-space-xs">
                    <div className="flex items-center justify-between font-body-regular text-body-regular text-on-surface-variant">
                      <span>Tiket Paket Open Trip ({pax} Pax)</span>
                      <span className="font-body-semibold text-on-surface font-bold">{formatRupiah(subtotal)}</span>
                    </div>
                    <div className="flex items-center justify-between font-caption text-caption text-on-surface-variant">
                      <span className="flex items-center gap-1">
                        <MaterialIcon name="check" className="text-[14px] text-[#059669]" /> SIMAKSI TNBTS ({pax} Pax)
                      </span>
                      <span className="text-[#059669] font-semibold font-bold">Termasuk</span>
                    </div>
                    <div className="flex items-center justify-between font-caption text-caption text-on-surface-variant">
                      <span className="flex items-center gap-1">
                        <MaterialIcon name="check" className="text-[14px] text-[#059669]" /> Asuransi Jasa Raharja
                      </span>
                      <span className="text-[#059669] font-semibold font-bold">Termasuk</span>
                    </div>
                    <div className="flex items-center justify-between font-caption text-caption text-on-surface-variant">
                      <span className="flex items-center gap-1">
                        <MaterialIcon name="check" className="text-[14px] text-[#059669]" /> Jeep Hardtop 4x4 Paguyuban
                      </span>
                      <span className="text-[#059669] font-semibold font-bold">Termasuk</span>
                    </div>

                    {/* Total Calculation */}
                    <div className="pt-space-sm mt-space-sm bg-surface-container-high/40 p-space-sm rounded-lg flex items-baseline justify-between border-t border-surface-container-high">
                      <div>
                        <span className="font-caption text-caption text-outline uppercase font-bold tracking-wider block">
                          Total Tagihan
                        </span>
                        <span className="font-caption text-caption text-outline">Termasuk Pajak & Retribusi</span>
                      </div>
                      <div className="text-right">
                        <span className="font-headline-md text-headline-md font-bold text-primary">
                          {formatRupiah(subtotal)}
                        </span>
                      </div>
                    </div>
                  </div>


                  {/* Persetujuan Legal */}
                  <label className="flex items-start gap-2.5 p-space-sm rounded-lg bg-surface-container-low/70 cursor-pointer mb-space-sm">
                    <input
                      type="checkbox"
                      checked={agreedToTerms}
                      onChange={(e) => setAgreedToTerms(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded text-primary accent-primary cursor-pointer shrink-0"
                    />
                    <span className="font-caption text-caption text-on-surface-variant leading-snug">
                      Saya menyetujui{" "}
                      <Link href="/syarat-ketentuan" target="_blank" className="text-primary font-bold underline">
                        Syarat &amp; Ketentuan
                      </Link>
                      ,{" "}
                      <Link href="/kebijakan-privasi" target="_blank" className="text-primary font-bold underline">
                        Kebijakan Privasi
                      </Link>
                      , dan{" "}
                      <Link href="/kebijakan-refund" target="_blank" className="text-primary font-bold underline">
                        Kebijakan Pembatalan / Refund
                      </Link>
                      .
                    </span>
                  </label>

                  {/* Big Action CTA Button */}
                  <button
                    disabled={isPending || Boolean(scheduleUnavailableReason)}
                    type="submit"
                    className="w-full py-3.5 px-space-md rounded-xl bg-secondary-container text-on-secondary font-body-semibold text-body-semibold shadow-md hover:bg-secondary transition-all flex items-center justify-center gap-space-sm font-bold disabled:opacity-50 cursor-pointer"
                  >
                    <span>{isPending ? "Memproses Kunci Kuota..." : "Lanjut ke Pembayaran Aman"}</span>
                    <MaterialIcon name="arrow_forward" className="text-[20px]" />
                  </button>
                </div>

                {/* Help Desk Assistance */}
                <a
                  href={buildCsWhatsappUrl(
                    `Halo CS Nusabook, saya butuh bantuan saat checkout paket ${tripTitle}.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-surface-container-low hover:bg-surface-container rounded-xl p-space-md flex items-center gap-space-md transition-colors"
                >
                  <div className="w-10 h-10 rounded-full bg-surface-container-lowest text-primary flex items-center justify-center shadow-xs shrink-0">
                    <MaterialIcon name="support_agent" className="text-[22px]" />
                  </div>
                  <div className="flex flex-col">
                    <span className="font-body-semibold text-body-semibold text-on-surface font-bold">
                      Butuh Bantuan Reservasi?
                    </span>
                    <span className="font-caption text-caption text-outline">
                      Chat WhatsApp CS Resmi Nusabook (Respon Cepat)
                    </span>
                  </div>
                </a>
              </div>
            </div>
          </div>

          {/* STICKY BOTTOM CHECKOUT BAR FOR MOBILE (< 1024px) */}
          <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-[11px] text-on-surface-variant font-medium">
                Total ({pax} Pax)
              </span>
              <div className="font-headline-sm text-base sm:text-lg font-bold text-primary">
                {formatRupiah(subtotal)}
              </div>
            </div>

            <button
              disabled={isPending}
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-secondary-container hover:bg-secondary text-on-secondary font-body-semibold text-sm font-bold shadow-md transition-all flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <span>{isPending ? "Memproses..." : "Lanjut Bayar"}</span>
              <MaterialIcon name="arrow_forward" className="text-[18px]" />
            </button>
          </div>
        </form>
      </main>

      {/* FOOTER */}
      <footer className="w-full bg-surface-container-low py-space-xl border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-6 lg:px-12 flex flex-col md:flex-row items-center justify-between gap-space-md text-on-surface-variant">
          <div className="flex items-center gap-space-sm">
            <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center font-bold text-lg shadow-xs">N</div>
            <span className="font-body-semibold text-body-semibold text-primary font-bold">
              Nusabook UMKM Pariwisata
            </span>
          </div>
          <div className="font-caption text-caption text-outline">© 2026 Nusabook Indonesia. Hak Cipta Dilindungi.</div>
        </div>
      </footer>
    </div>
  );
}
