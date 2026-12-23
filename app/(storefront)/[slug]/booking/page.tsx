"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { useRouter, useSearchParams, useParams } from "next/navigation";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/icon";
import { BookingStepper } from "@/components/bookings/booking-stepper";
import { CountdownTimer } from "@/components/bookings/countdown-timer";
import { BookingRetrieveModal } from "@/components/marketplace/booking-retrieve-modal";
import { createClient } from "@/lib/supabase/client";
import { buildCsWhatsappUrl } from "@/lib/config/site";
import {
  getCustomerSession,
  clearCustomerSession,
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

const DOB_DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1));
const DOB_MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
const DOB_YEARS = Array.from({ length: 2026 - 1950 + 1 }, (_, i) =>
  String(1950 + i)
);

function parseDobParts(dob: string): {
  day: string;
  month: string;
  year: string;
} {
  if (!dob) return { day: "", month: "", year: "" };
  const parts = dob.split("/");
  if (parts.length === 3) {
    return {
      day: parts[0] || "",
      month: parts[1] || "",
      year: parts[2] || "",
    };
  }
  return { day: "", month: "", year: "" };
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

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [agreedToTerms, setAgreedToTerms] = useState<boolean>(false);
  const [scheduleUnavailableReason, setScheduleUnavailableReason] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);
  const [isPending, startTransition] = useTransition();
  const [isProfileOpen, setIsProfileOpen] = useState<boolean>(false);
  const [isTrackModalOpen, setIsTrackModalOpen] = useState<boolean>(false);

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

  // Load Customer Session & Saved Travelers for 1-Click Auto-Fill (strictly when logged in)
  useEffect(() => {
    const session = getCustomerSession();
    if (session) {
      setLoggedCustomer(session);
      setSavedTravelers(getSavedTravelers());
      setCustomerName((prev) => prev || session.fullName);
      setCustomerEmail((prev) => prev || session.email);
      setCustomerWhatsapp((prev) => prev || session.phoneNumber);
    } else {
      setLoggedCustomer(null);
      setSavedTravelers([]);
    }
  }, []);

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
        const applyScheduleFilter = (baseQuery: any) => {
          if (scheduleId && scheduleId !== "sched-1") {
            return baseQuery.eq("id", scheduleId);
          }
          return baseQuery
            .eq("tour_packages.travel_agents.slug", slug)
            .eq("status", "OPEN")
            .order("departure_date", { ascending: true })
            .limit(1);
        };

        let { data: scheduleData, error } = await applyScheduleFilter(
          (supabase.from("trip_schedules") as any)
            .select("*, tour_packages!inner(*, travel_agents!inner(*))")
            .is("deleted_at", null)
            .is("tour_packages.deleted_at", null)
        ).maybeSingle();

        if (error && /deleted_at|does not exist/i.test(error.message || "")) {
          const legacyRes = await applyScheduleFilter(
            (supabase.from("trip_schedules") as any).select(
              "*, tour_packages!inner(*, travel_agents!inner(*))"
            )
          ).maybeSingle();
          scheduleData = legacyRes.data;
          error = legacyRes.error;
        }

        const todayJakarta = new Date(Date.now() + 7 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10);

        if (!error && scheduleData && isMounted) {
          const depDateStr = String(scheduleData.departure_date || "").slice(0, 10);
          const dbTotal = Number((scheduleData as any).total_quota || 0);
          const dbReserved = Number((scheduleData as any).reserved_quota || 0);
          const dbBooked = Number((scheduleData as any).booked_quota || 0);
          const dbRemaining = Math.max(0, dbTotal - dbReserved - dbBooked);
          const isDbFutureOpen =
            (scheduleData as any).status === "OPEN" &&
            (!depDateStr || depDateStr >= todayJakarta) &&
            dbRemaining > 0;

          if (isDbFutureOpen) {
            const pkg = (scheduleData as any).tour_packages;
            const agent = pkg?.travel_agents;

            if (pkg?.title) setTripTitle(pkg.title);
            if (pkg?.thumbnail_url && !String(pkg.thumbnail_url).includes("unsplash.com")) {
              setTripThumbnailUrl(pkg.thumbnail_url);
            }
            if (pkg?.meeting_point) setMeetingPoint(pkg.meeting_point);
            if (agent?.business_name) setAgentBusinessName(agent.business_name);
            if (scheduleData.price_per_pax) {
              setPricePerPax(Number(scheduleData.price_per_pax));
            }
            if (dbTotal > 0 && dbRemaining < pax) {
              setScheduleUnavailableReason(
                `Sisa kursi tidak mencukupi (tersedia ${dbRemaining} kursi).`
              );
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
        }
      } catch {
        // Fallback to public catalog quota API below
      }

      try {
        const res = await fetch("/api/packages/quota", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          const tripParam = searchParams.get("trip") || "";
          const detailById = data?.scheduleDetails?.[scheduleId];
          const catalogEntry = Array.isArray(data?.catalog)
            ? data.catalog.find(
                (item: any) =>
                  (tripParam && item.slug === tripParam) || item.agentSlug === slug
              )
            : null;
          const resolved =
            detailById ||
            (catalogEntry && data?.scheduleDetails?.[catalogEntry.scheduleId]) ||
            null;

          if (resolved && isMounted) {
            setTripTitle(resolved.tripTitle);
            if (resolved.thumbnailUrl) setTripThumbnailUrl(resolved.thumbnailUrl);
            if (resolved.meetingPoint) setMeetingPoint(resolved.meetingPoint);
            if (resolved.agentBusinessName) {
              setAgentBusinessName(resolved.agentBusinessName);
            }
            if (resolved.pricePerPax) setPricePerPax(Number(resolved.pricePerPax));
            if (resolved.departureDate) {
              const dateObj = new Date(resolved.departureDate);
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
            if (resolved.isSoldOut || resolved.availableSeats <= 0) {
              setScheduleUnavailableReason(
                "Jadwal keberangkatan ini sudah ditutup atau penuh."
              );
            } else if (resolved.availableSeats < pax) {
              setScheduleUnavailableReason(
                `Sisa kursi tidak mencukupi (tersedia ${resolved.availableSeats} kursi).`
              );
            } else {
              setScheduleUnavailableReason(null);
            }
            return;
          }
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

  const handlePassengerChange = (index: number, field: keyof PassengerInput, value: string) => {
    setPassengers((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const handlePassengerDobChange = (
    index: number,
    part: "day" | "month" | "year",
    value: string
  ) => {
    setPassengers((prev) => {
      const updated = [...prev];
      const current = parseDobParts(updated[index]?.dateOfBirth || "");
      const next = { ...current, [part]: value };
      const combined =
        !next.day && !next.month && !next.year
          ? ""
          : `${next.day}/${next.month}/${next.year}`;
      updated[index] = { ...updated[index], dateOfBirth: combined };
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
      const dobParts = parseDobParts(passengers[i].dateOfBirth);
      if (!dobParts.day || !dobParts.month || !dobParts.year) {
        setErrorMsg(
          `Tanggal lahir peserta #${i + 1} wajib dipilih lengkap (Tanggal / Bulan / Tahun).`
        );
        return;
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
            pickupLocation: meetingPoint.trim() || undefined,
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
      {/* TOP HEADER (SAMA DENGAN HOME) */}
      <header className="fixed top-0 w-full z-50 bg-surface/95 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.06)] border-b border-outline-variant/15 transition-all duration-300">
        <div className="h-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 flex items-center justify-between">
          {/* LEFT: Logo + Navigation Pills */}
          <div className="flex items-center gap-3">
            <Link className="flex items-center gap-space-xs" href="/">
              <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center font-bold text-lg shadow-sm">
                N
              </div>
              <span className="font-headline-sm text-headline-sm font-bold text-primary transition-colors">
                Nusabook
              </span>
            </Link>

            <Link
              href="/explore"
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold transition-all shadow-sm"
            >
              <MaterialIcon name="explore" className="text-[14px]" />
              Jelajah Wisata
            </Link>
            <button
              type="button"
              onClick={() => setIsTrackModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-sm cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200"
              title="Lacak atau Buka Kembali E-Tiket Anda"
            >
              <MaterialIcon name="confirmation_number" className="text-sm" />
              <span>Cek Tiket Saya</span>
            </button>
            <Link
              href="/register?role=agent"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-sm bg-orange-500 hover:bg-orange-600 text-white"
              title="Pendaftaran Agen Tour & Travel Baru"
            >
              <MaterialIcon name="handshake" className="text-sm" />
              <span>Gabung Mitra</span>
            </Link>
          </div>

          <div className="flex items-center gap-space-md">
            <div className="relative">
              <button
                className="w-9 h-9 rounded-lg flex items-center justify-center transition-all text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                type="button"
              >
                <MaterialIcon name="notifications" className="text-[22px]" />
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-secondary-container" />
              </button>
            </div>

            {/* Profile Dropdown Container */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsProfileOpen(!isProfileOpen)}
                className="flex items-center gap-space-sm pl-space-xs cursor-pointer p-1.5 rounded-xl transition-colors hover:bg-surface-container-low text-on-surface"
              >
                <div className="w-8 h-8 rounded-full bg-primary-container text-primary font-bold text-xs flex items-center justify-center shadow-sm">
                  {loggedCustomer ? loggedCustomer.fullName.charAt(0).toUpperCase() : "PN"}
                </div>
                <div className="hidden sm:flex flex-col text-left">
                  <span className="font-body-semibold text-body-semibold leading-tight font-bold text-on-surface">
                    {loggedCustomer ? loggedCustomer.fullName : "Portal Akses"}
                  </span>
                  <span className="font-caption text-caption text-outline">
                    {loggedCustomer ? "Akun Wisatawan" : "Wisatawan & Mitra"}
                  </span>
                </div>
                <MaterialIcon
                  name="expand_more"
                  className={`text-lg transition-transform duration-200 text-on-surface-variant ${
                    isProfileOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {/* Profile Dropdown Menu */}
              {isProfileOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-surface-container-lowest rounded-xl shadow-xl border border-outline-variant/20 py-2 z-50 text-xs text-on-surface">
                  <div className="px-4 py-2.5 border-b border-outline-variant/15">
                    <p className="font-body-semibold text-on-surface font-bold text-xs">
                      {loggedCustomer ? loggedCustomer.fullName : "Akses Akun NusaBook"}
                    </p>
                    <p className="text-on-surface-variant text-[11px]">
                      {loggedCustomer ? loggedCustomer.email : "Pilih Portal Wisatawan atau Mitra"}
                    </p>
                  </div>
                  <div className="py-1">
                    {loggedCustomer && (
                      <Link
                        href="/account"
                        onClick={() => setIsProfileOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2.5 text-on-surface hover:bg-surface-container-low font-body-semibold transition-colors font-bold"
                      >
                        <MaterialIcon name="confirmation_number" className="text-base text-primary" />
                        <span>Portal Wisatawan (Tiket Saya)</span>
                      </Link>
                    )}
                    <Link
                      href="/dashboard"
                      onClick={() => setIsProfileOpen(false)}
                      className="flex items-center gap-2.5 px-4 py-2.5 text-on-surface hover:bg-surface-container-low font-body-semibold transition-colors"
                    >
                      <MaterialIcon name="dashboard" className="text-base text-primary" />
                      <span>Dashboard Mitra Travel</span>
                    </Link>
                    {loggedCustomer ? (
                      <button
                        type="button"
                        onClick={async () => {
                          setIsProfileOpen(false);
                          try {
                            await createClient().auth.signOut();
                          } catch {
                            // ignore network error
                          }
                          clearCustomerSession();
                          setLoggedCustomer(null);
                          router.push("/login");
                        }}
                        className="w-full text-left flex items-center gap-2.5 px-4 py-2.5 text-error font-body-semibold hover:bg-error-container/20 transition-colors cursor-pointer"
                      >
                        <MaterialIcon name="logout" className="text-base text-error" />
                        <span>Ganti Akun / Keluar</span>
                      </button>
                    ) : (
                      <Link
                        href="/login"
                        onClick={() => setIsProfileOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2.5 text-error font-body-semibold hover:bg-error-container/20 transition-colors"
                      >
                        <MaterialIcon name="login" className="text-base text-error" />
                        <span>Masuk Akun</span>
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* MAIN CONTAINER */}
      <main className="w-full pt-16 bg-surface min-h-[calc(100vh-14rem)] flex-1 pb-20 lg:pb-0">
        <form onSubmit={handleSubmit} className="flex flex-col w-full">
          {/* Unified 3-Step Traveloka Progress Stepper */}
          <BookingStepper currentStep={1} />

          {/* Pessimistic Slot-Lock Urgency Countdown Banner */}
          <div className="w-full bg-[#fffbeb] border-b border-[#fef3c7] py-2.5 px-6 lg:px-12 text-[#92400e] text-caption font-body-semibold">
            <div className="max-w-7xl mx-auto flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MaterialIcon name="timer" className="text-[18px] text-secondary" />
                <span>
                  Sisa Waktu Kunci Kuota Kursi:{" "}
                  <CountdownTimer initialSeconds={19 * 60 + 42} variant="inline" />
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
                        <Link
                          href={`/login?role=customer&redirect=${encodeURIComponent(`/${slug}/booking?scheduleId=${scheduleId}&pax=${pax}`)}`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-bold shadow-xs hover:bg-primary-container transition-colors"
                        >
                          <MaterialIcon name="login" className="text-sm" />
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
                      <label className="font-body-semibold text-body-semibold text-on-surface font-bold">
                        Nomor WhatsApp <span className="text-error">*</span>
                      </label>
                      <input
                        className="w-full px-space-md py-space-sm rounded-lg bg-surface font-body-regular text-on-surface focus:outline-none focus:bg-surface-container-lowest shadow-inner border border-surface-container-high"
                        placeholder="+62 812 3456 7890"
                        type="tel"
                        value={customerWhatsapp}
                        onChange={(e) => setCustomerWhatsapp(e.target.value)}
                        required
                      />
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

                          {/* DOB: 3 Kolom Dipisahkan "/" */}
                          {(() => {
                            const dobParts = parseDobParts(passenger.dateOfBirth);
                            return (
                              <div className="flex flex-col gap-space-xs">
                                <label className="font-body-semibold text-body-semibold text-on-surface font-bold">
                                  Tanggal Lahir <span className="text-error">*</span>
                                </label>
                                <div className="flex items-center gap-1.5">
                                  <select
                                    aria-label={`Tanggal lahir peserta ${idx + 1}`}
                                    value={dobParts.day}
                                    onChange={(e) =>
                                      handlePassengerDobChange(idx, "day", e.target.value)
                                    }
                                    className="w-[78px] shrink-0 px-2.5 py-space-sm rounded-lg bg-surface-container-lowest font-body-regular text-on-surface shadow-sm focus:outline-none focus:ring-1 focus:ring-primary border border-surface-container-high cursor-pointer"
                                    required
                                  >
                                    <option value="">Tgl</option>
                                    {DOB_DAYS.map((d) => (
                                      <option key={d} value={d}>
                                        {d}
                                      </option>
                                    ))}
                                  </select>
                                  <span className="text-outline font-bold select-none">/</span>
                                  <select
                                    aria-label={`Bulan lahir peserta ${idx + 1}`}
                                    value={dobParts.month}
                                    onChange={(e) =>
                                      handlePassengerDobChange(idx, "month", e.target.value)
                                    }
                                    className="flex-1 min-w-0 px-2.5 py-space-sm rounded-lg bg-surface-container-lowest font-body-regular text-on-surface shadow-sm focus:outline-none focus:ring-1 focus:ring-primary border border-surface-container-high cursor-pointer"
                                    required
                                  >
                                    <option value="">Bulan</option>
                                    {DOB_MONTHS.map((m) => (
                                      <option key={m} value={m}>
                                        {m}
                                      </option>
                                    ))}
                                  </select>
                                  <span className="text-outline font-bold select-none">/</span>
                                  <select
                                    aria-label={`Tahun lahir peserta ${idx + 1}`}
                                    value={dobParts.year}
                                    onChange={(e) =>
                                      handlePassengerDobChange(idx, "year", e.target.value)
                                    }
                                    className="w-[92px] shrink-0 px-2.5 py-space-sm rounded-lg bg-surface-container-lowest font-body-regular text-on-surface shadow-sm focus:outline-none focus:ring-1 focus:ring-primary border border-surface-container-high cursor-pointer"
                                    required
                                  >
                                    <option value="">Tahun</option>
                                    {DOB_YEARS.map((y) => (
                                      <option key={y} value={y}>
                                        {y}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            );
                          })()}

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

                {/* Section C: Titik Kumpul (hanya tampil jika diatur oleh mitra pada paket) */}
                {meetingPoint.trim() && (
                  <div className="bg-surface-container-lowest rounded-xl p-space-lg shadow-sm">
                    <div className="flex items-center gap-space-xs mb-space-xs">
                      <MaterialIcon name="pin_drop" className="text-primary text-[20px]" />
                      <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                        Titik Kumpul Keberangkatan
                      </h2>
                    </div>
                    <p className="font-caption text-caption text-on-surface-variant mb-space-sm">
                      Lokasi berkumpul resmi sesuai ketentuan mitra penyelenggara.
                    </p>
                    <div className="p-space-md rounded-xl bg-surface-container-low border border-primary/30 flex items-start gap-space-sm">
                      <MaterialIcon name="location_on" className="text-primary text-xl shrink-0 mt-0.5" />
                      <div className="flex flex-col gap-0.5">
                        <span className="font-body-semibold text-body-semibold text-on-surface font-bold">
                          {meetingPoint}
                        </span>
                        <span className="font-caption text-caption text-on-surface-variant">
                          Detail koordinasi keberangkatan akan dikirim bersama E-Tiket setelah pembayaran terverifikasi.
                        </span>
                      </div>
                    </div>
                  </div>
                )}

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
                    {meetingPoint.trim() && (
                      <div className="flex items-center justify-between">
                        <span className="text-outline flex items-center gap-1">
                          <MaterialIcon name="location_on" className="text-[16px]" /> Titik Kumpul
                        </span>
                        <span className="font-body-semibold text-on-surface truncate ml-2 font-bold">
                          {meetingPoint}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Transparent Price Breakdown */}
                  <div className="pt-space-sm mb-space-md space-y-space-xs">
                    <div className="flex items-center justify-between font-body-regular text-body-regular text-on-surface-variant">
                      <span>Tiket Paket Wisata ({pax} Pax)</span>
                      <span className="font-body-semibold text-on-surface font-bold">{formatRupiah(subtotal)}</span>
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

      <BookingRetrieveModal
        open={isTrackModalOpen}
        onClose={() => setIsTrackModalOpen(false)}
      />
    </div>
  );
}
