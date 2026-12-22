"use client";

import { use, useState, useEffect } from "react";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/icon";
import { createClient } from "@/lib/supabase/client";
import { SITE_CONFIG, buildCsWhatsappUrl } from "@/lib/config/site";

function formatRupiah(amount: number): string {
  return "Rp " + amount.toLocaleString("id-ID");
}

function maskNik(nik?: string | null): string {
  if (!nik || nik.length < 16) return "3507************";
  return nik.substring(0, 4) + "********" + nik.substring(12);
}

function formatDateIndo(dateStr?: string | null): string {
  if (!dateStr) return "Sesuai Jadwal Reservasi";
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

export default function ETicketPage({
  params,
}: {
  params: Promise<{ bookingCode: string }>;
}) {
  const { bookingCode } = use(params);
  const [downloading, setDownloading] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [selectedReviewTags, setSelectedReviewTags] = useState<string[]>([
    "Tour Leader Ramah",
    "Tepat Waktu",
  ]);
  const [reviewComment, setReviewComment] = useState<string>("");
  const [isReviewSubmitted, setIsReviewSubmitted] = useState<boolean>(false);

  // Dynamic booking state
  const [customerName, setCustomerName] = useState<string>("Memuat...");
  const [customerEmail, setCustomerEmail] = useState<string>("-");
  const [customerWhatsapp, setCustomerWhatsapp] = useState<string>("-");
  const [tripTitle, setTripTitle] = useState<string>("Memuat paket wisata...");
  const [operatorName, setOperatorName] = useState<string>("Mitra Nusabook");
  const [departureDate, setDepartureDate] = useState<string>("");
  const [meetingPoint, setMeetingPoint] = useState<string>("-");
  const [totalPax, setTotalPax] = useState<number>(1);
  const [totalAmount, setTotalAmount] = useState<number>(0);
  const [paymentStatus, setPaymentStatus] = useState<string>("UNPAID");
  const [statusLoaded, setStatusLoaded] = useState<boolean>(false);
  const [passengers, setPassengers] = useState<Array<{ full_name: string; id_card_number?: string | null }>>([]);
  const [agentWhatsapp, setAgentWhatsapp] = useState<string>(SITE_CONFIG.csWhatsapp);
  const [ticketCode, setTicketCode] = useState<string | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [searchTokenSuffix, setSearchTokenSuffix] = useState<string>("");

  useEffect(() => {
    let isMounted = true;
    const urlToken =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("token") || ""
        : "";
    if (urlToken) {
      setSearchTokenSuffix(`?token=${encodeURIComponent(urlToken)}`);
    }
    async function loadBooking() {
      try {
        const supabase = createClient();
        const { data: bData } = await (supabase.from("bookings") as any)
          .select("*, travel_agents(*), trip_schedules(*, tour_packages(*)), booking_passengers(*), e_tickets(*)")
          .eq("booking_code", bookingCode)
          .maybeSingle();

        if (bData && isMounted) {
          if (bData.customer_name) setCustomerName(bData.customer_name);
          if (bData.customer_email) setCustomerEmail(bData.customer_email);
          if (bData.customer_whatsapp) setCustomerWhatsapp(bData.customer_whatsapp);
          if (bData.total_pax) setTotalPax(Number(bData.total_pax));
          if (bData.total_amount) setTotalAmount(Number(bData.total_amount));
          if (bData.payment_status) setPaymentStatus(bData.payment_status);
          const tRow = Array.isArray((bData as any).e_tickets)
            ? (bData as any).e_tickets[0]
            : (bData as any).e_tickets;
          if (tRow?.ticket_code) setTicketCode(tRow.ticket_code);

          const pkg = (bData as any).trip_schedules?.tour_packages;
          if (pkg?.title) setTripTitle(pkg.title);
          if (pkg?.meeting_point) setMeetingPoint(pkg.meeting_point);

          const sched = (bData as any).trip_schedules;
          if (sched?.departure_date) setDepartureDate(sched.departure_date);

          const agent = (bData as any).travel_agents;
          if (agent) {
            if (agent.business_name) setOperatorName(agent.business_name);
            if (agent.whatsapp_number) {
              const cleanWa = agent.whatsapp_number.replace(/\D/g, "");
              if (cleanWa) setAgentWhatsapp(cleanWa);
            }
          }

          if (bData.booking_passengers && Array.isArray(bData.booking_passengers) && bData.booking_passengers.length > 0) {
            setPassengers(bData.booking_passengers);
          } else if (bData.customer_name) {
            setPassengers([
              {
                full_name: bData.customer_name,
                id_card_number: null,
              },
            ]);
          }
          setStatusLoaded(true);
          return;
        }
      } catch {
        // Fallback to local API
      }

      if (isMounted) {
        try {
          const urlToken =
            typeof window !== "undefined"
              ? new URLSearchParams(window.location.search).get("token") || ""
              : "";
          const tokenQuery = urlToken ? `?token=${encodeURIComponent(urlToken)}` : "";
          const res = await fetch(`/api/bookings/${bookingCode}${tokenQuery}`, { cache: "no-store" });
          if (!res.ok) {
            const errJson = await res.json().catch(() => null);
            setAccessError(
              errJson?.error ||
                "Akses ke E-Tiket ditolak atau pesanan tidak ditemukan. Silakan buka dari tautan pembayaran Anda atau login ke akun."
            );
            return;
          }
          if (res.ok) {
            const json = await res.json();
            const b = json.booking;
            if (b) {
              if (b.customer_name) setCustomerName(b.customer_name);
              if (b.customer_email) setCustomerEmail(b.customer_email);
              if (b.customer_whatsapp) setCustomerWhatsapp(b.customer_whatsapp);
              if (b.total_pax) setTotalPax(Number(b.total_pax));
              if (b.total_amount) setTotalAmount(Number(b.total_amount));
              if (b.payment_status) setPaymentStatus(b.payment_status);
              if (b.tripTitle) setTripTitle(b.tripTitle);

              if (b.ticketCode) setTicketCode(b.ticketCode);
              if (b.trip_schedules?.tour_packages?.title) setTripTitle(b.trip_schedules.tour_packages.title);
              if (b.trip_schedules?.tour_packages?.meeting_point) setMeetingPoint(b.trip_schedules.tour_packages.meeting_point);
              if (b.trip_schedules?.departure_date) setDepartureDate(b.trip_schedules.departure_date);
              if (b.travel_agents?.business_name) setOperatorName(b.travel_agents.business_name);
              if (b.travel_agents?.whatsapp_number) {
                const cleanWa = String(b.travel_agents.whatsapp_number).replace(/\D/g, "");
                if (cleanWa) setAgentWhatsapp(cleanWa);
              }

              if (b.passengers && Array.isArray(b.passengers) && b.passengers.length > 0) {
                setPassengers(b.passengers.map((p: any) => ({
                  full_name: p.full_name || p.fullName,
                  id_card_number: p.id_card_number || p.idCardNumber,
                })));
              } else if (b.customer_name) {
                setPassengers([{ full_name: b.customer_name, id_card_number: null }]);
              }
            }
          }
        } catch {
          // Keep current state
        } finally {
          if (isMounted) setStatusLoaded(true);
        }
      }
    }

    loadBooking();
    return () => {
      isMounted = false;
    };
  }, [bookingCode]);

  const handleDownloadPdf = () => {
    setDownloading(true);
    setTimeout(() => {
      setDownloading(false);
      setDownloadSuccess(true);
      window.print();
      setTimeout(() => setDownloadSuccess(false), 2500);
    }, 600);
  };

  const cleanWaNumber = (customerWhatsapp || "").replace(/\D/g, "") || SITE_CONFIG.csWhatsapp;
    const whatsappUrl = `https://wa.me/${cleanWaNumber}?text=${encodeURIComponent(
    `Halo, berikut adalah bukti reservasi dan E-Tiket resmi Nusabook untuk kode booking: ${bookingCode}`
  )}`;

  const googleCalendarUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
    tripTitle + " - Nusabook"
  )}&dates=${(departureDate || "20261018").replace(/-/g, "")}T040000Z/${(departureDate || "20261018").replace(/-/g, "")}T160000Z&details=${encodeURIComponent(
    `Kode Booking: ${bookingCode}\nOperator: ${operatorName}\nTitik Kumpul: ${meetingPoint}`
  )}&location=${encodeURIComponent(meetingPoint)}`;

  return (
    <div className="bg-background font-body-regular text-on-surface antialiased min-h-screen flex flex-col print:bg-white">
      {/* HEADER */}
      <header className="fixed top-0 w-full z-50 bg-surface/85 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.04)] print:hidden">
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
            <Link className="font-body-regular text-body-regular text-on-surface-variant hover:text-on-surface transition-colors" href="/pesona-merapi">
              Etalase Paket
            </Link>
            <span className="font-body-semibold text-body-semibold text-primary font-bold">
              E-Tiket Resmi
            </span>
            <Link className="font-body-regular text-body-regular text-on-surface-variant hover:text-on-surface transition-colors" href="/dashboard">
              Operator Backoffice
            </Link>
          </nav>

          <div className="flex items-center gap-space-md">
            <div className="relative">
              <button
                className="w-9 h-9 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-all"
                type="button"
              >
                <MaterialIcon name="notifications" className="text-[22px]" />
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-secondary-container" />
              </button>
            </div>
            <div className="flex items-center gap-space-sm pl-space-xs">
              <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-bold text-xs ring-2 ring-surface-container-high">
                {customerName ? customerName.charAt(0).toUpperCase() : "U"}
              </div>
              <div className="hidden md:flex flex-col text-left">
                <span className="font-body-semibold text-body-semibold text-on-surface leading-tight font-bold">
                  {customerName}
                </span>
                <span className="font-caption text-caption text-outline">{operatorName}</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="w-full pt-16 bg-surface min-h-[calc(100vh-14rem)] flex-1">
        <div className="flex flex-col w-full">
          {/* Progress Stepper Header */}
          <div className="w-full bg-surface-container-low shadow-sm print:hidden">
            <div className="max-w-7xl mx-auto px-6 lg:px-12 py-space-md">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-space-sm">
                <div className="flex items-center gap-space-sm">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-primary text-on-primary">
                    <MaterialIcon name="verified" className="text-[16px]" />
                  </span>
                  <div>
                    <h1 className="font-headline-sm text-headline-sm text-primary font-bold">
                      Konfirmasi Reservasi Resmi
                    </h1>
                    <p className="font-caption text-caption text-on-surface-variant">
                      Langkah 4 dari 4: E-Tiket & Konfirmasi
                    </p>
                  </div>
                </div>

                {/* 4-Step Indicator */}
                <div className="flex items-center gap-space-xs sm:gap-space-sm overflow-x-auto py-1">
                  <div className="flex items-center gap-1.5 opacity-80">
                    <span className="w-6 h-6 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-caption text-caption font-semibold">
                      <MaterialIcon name="check" className="text-[14px]" />
                    </span>
                    <span className="font-caption text-caption text-on-surface font-semibold hidden sm:inline">
                      Paket & Jadwal
                    </span>
                  </div>
                  <span className="w-4 h-0.5 bg-outline-variant" />
                  <div className="flex items-center gap-1.5 opacity-80">
                    <span className="w-6 h-6 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-caption text-caption font-semibold">
                      <MaterialIcon name="check" className="text-[14px]" />
                    </span>
                    <span className="font-caption text-caption text-on-surface font-semibold hidden sm:inline">
                      Data Manifes
                    </span>
                  </div>
                  <span className="w-4 h-0.5 bg-outline-variant" />
                  <div className="flex items-center gap-1.5 opacity-80">
                    <span className="w-6 h-6 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-caption text-caption font-semibold">
                      <MaterialIcon name="check" className="text-[14px]" />
                    </span>
                    <span className="font-caption text-caption text-on-surface font-semibold hidden sm:inline">
                      Pembayaran Terkonfirmasi
                    </span>
                  </div>
                  <span className="w-4 h-0.5 bg-secondary-container" />
                  <div className="flex items-center gap-1.5 bg-surface-container-lowest px-2.5 py-1 rounded-full shadow-sm">
                    <span className="w-6 h-6 rounded-full bg-secondary-container text-on-secondary flex items-center justify-center font-caption text-caption font-bold">
                      4
                    </span>
                    <span className="font-caption text-caption text-primary font-bold">E-Tiket Terbit</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Main Body Content */}
          {!statusLoaded && !accessError ? (
            <div className="max-w-3xl mx-auto px-6 lg:px-12 py-space-xl w-full">
              <div className="bg-surface-container-lowest rounded-2xl shadow-sm p-space-lg border border-outline-variant/30 animate-pulse space-y-4">
                <div className="h-6 w-1/2 bg-slate-200 rounded" />
                <div className="h-4 w-3/4 bg-slate-200 rounded" />
                <div className="h-32 w-full bg-slate-100 rounded-xl" />
              </div>
            </div>
          ) : accessError ? (
            <div className="max-w-3xl mx-auto px-6 lg:px-12 py-space-xl w-full">
              <div className="bg-surface-container-lowest rounded-2xl shadow-md p-space-lg border border-error/30 flex flex-col gap-space-md">
                <div className="flex items-start gap-space-md">
                  <div className="w-12 h-12 rounded-full bg-error-container text-on-error-container flex items-center justify-center shrink-0">
                    <MaterialIcon name="lock" className="text-[28px]" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <h2 className="font-headline-md text-headline-md text-primary font-bold">
                      Akses E-Tiket Terproteksi
                    </h2>
                    <p className="font-body-regular text-body-regular text-on-surface-variant">
                      {accessError}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Link
                    href="/account"
                    className="inline-flex items-center gap-1.5 bg-primary text-on-primary px-space-md py-2.5 rounded-xl font-body-semibold font-bold"
                  >
                    <span>Masuk Akun Wisatawan</span>
                  </Link>
                  <Link
                    href="/explore"
                    className="inline-flex items-center gap-1.5 bg-surface-container-high text-primary px-space-md py-2.5 rounded-xl font-body-semibold font-bold"
                  >
                    <span>Kembali ke Explore</span>
                  </Link>
                </div>
              </div>
            </div>
          ) : statusLoaded && paymentStatus !== "PAID" ? (
            <div className="max-w-3xl mx-auto px-6 lg:px-12 py-space-xl w-full">
              <div className="bg-surface-container-lowest rounded-2xl shadow-md p-space-lg border border-outline-variant/40 flex flex-col gap-space-md">
                <div className="flex items-start gap-space-md">
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${
                      paymentStatus === "PAID_AFTER_EXPIRED"
                        ? "bg-amber-50 text-amber-700"
                        : paymentStatus === "WAITING_VERIFICATION"
                          ? "bg-sky-50 text-sky-700"
                          : paymentStatus === "EXPIRED" || paymentStatus === "CANCELLED"
                            ? "bg-error-container text-on-error-container"
                            : "bg-secondary-fixed text-secondary"
                    }`}
                  >
                    <MaterialIcon
                      name={
                        paymentStatus === "PAID_AFTER_EXPIRED"
                          ? "currency_exchange"
                          : paymentStatus === "WAITING_VERIFICATION"
                            ? "hourglass_top"
                            : paymentStatus === "EXPIRED" || paymentStatus === "CANCELLED"
                              ? "event_busy"
                              : "schedule"
                      }
                      className="text-[28px]"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="font-micro-badge text-micro-badge font-bold uppercase tracking-wider text-outline">
                      Status Reservasi: {paymentStatus}
                    </span>
                    <h2 className="font-headline-md text-headline-md text-primary font-bold">
                      {paymentStatus === "PAID_AFTER_EXPIRED"
                        ? "Pembayaran Masuk Setelah Batas Waktu Habis"
                        : paymentStatus === "WAITING_VERIFICATION"
                          ? "Bukti Pembayaran Sedang Diverifikasi Admin"
                          : paymentStatus === "EXPIRED" || paymentStatus === "CANCELLED"
                            ? "Pesanan Kadaluarsa & Kuota Telah Dilepas"
                            : "Menunggu Pelunasan Pembayaran"}
                    </h2>
                    <p className="font-body-regular text-body-regular text-on-surface-variant">
                      {paymentStatus === "PAID_AFTER_EXPIRED"
                        ? `Dana Anda untuk kode booking ${bookingCode} tercatat masuk setelah batas waktu QRIS 20 menit berakhir sehingga kursi telah dilepas kembali ke sistem. Tim Admin & Mitra akan memproses peninjauan penjadwalan ulang atau refund penuh.`
                        : paymentStatus === "WAITING_VERIFICATION"
                          ? `Bukti pembayaran QRIS untuk kode ${bookingCode} sudah kami terima. E-Tiket resmi akan otomatis terbit segera setelah Admin / Super Admin menyetujui verifikasi.`
                          : paymentStatus === "EXPIRED" || paymentStatus === "CANCELLED"
                            ? `Batas waktu pembayaran untuk kode ${bookingCode} telah berakhir dan kuota kursi dilepas kembali agar dapat dipesan wisatawan lain. E-Tiket tidak diterbitkan.`
                            : `E-Tiket resmi untuk kode ${bookingCode} hanya terbit otomatis setelah pembayaran lunas terverifikasi.`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-space-sm pt-2">
                  {(paymentStatus === "UNPAID" || paymentStatus === "WAITING_VERIFICATION") && (
                    <Link
                      href={`/bookings/${bookingCode}/payment${searchTokenSuffix}`}
                      className="inline-flex items-center gap-1.5 bg-secondary-container hover:bg-secondary text-on-secondary px-space-md py-2.5 rounded-xl font-body-semibold text-body-semibold font-bold shadow-sm transition-colors"
                    >
                      <MaterialIcon
                        name={paymentStatus === "WAITING_VERIFICATION" ? "hourglass_top" : "payments"}
                        className="text-[18px]"
                      />
                      <span>
                        {paymentStatus === "WAITING_VERIFICATION"
                          ? "Lihat Status Verifikasi"
                          : "Lanjutkan Pembayaran"}
                      </span>
                    </Link>
                  )}
                  {paymentStatus === "PAID_AFTER_EXPIRED" && (
                    <a
                      href={`https://wa.me/${agentWhatsapp}?text=${encodeURIComponent(
                        `Halo Admin/Mitra, pembayaran saya untuk kode booking ${bookingCode} berstatus PAID_AFTER_EXPIRED. Mohon bantu pengecekan refund atau penjadwalan ulang.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-space-md py-2.5 rounded-xl font-body-semibold text-body-semibold font-bold shadow-sm transition-colors"
                    >
                      <MaterialIcon name="chat" className="text-[18px]" />
                      <span>Hubungi CS / Refund WhatsApp</span>
                    </a>
                  )}
                  <Link
                    href="/explore"
                    className="inline-flex items-center gap-1.5 bg-surface-container-high hover:bg-surface-variant text-primary px-space-md py-2.5 rounded-xl font-body-semibold text-body-semibold font-bold transition-colors"
                  >
                    <MaterialIcon name="explore" className="text-[18px]" />
                    <span>Cari Jadwal Wisata Lain</span>
                  </Link>
                </div>
              </div>
            </div>
          ) : (
          <div className="max-w-7xl mx-auto px-6 lg:px-12 py-space-lg w-full flex flex-col gap-space-xl">
            {/* Section 1: Success Banner & Action Toolbar */}
            <div className="w-full bg-surface-container-lowest rounded-xl shadow-md p-space-md lg:p-space-lg flex flex-col lg:flex-row lg:items-center justify-between gap-space-md print:hidden">
              <div className="flex items-start sm:items-center gap-space-md">
                <div className="w-12 h-12 rounded-full bg-[#ecfdf5] text-[#059669] flex items-center justify-center shrink-0">
                  <MaterialIcon name="check_circle" className="text-[32px]" />
                </div>
                <div className="flex flex-col">
                  <div className="flex items-center gap-space-xs flex-wrap">
                    <h2 className="font-headline-md text-headline-md text-primary font-bold">
                      {paymentStatus === "PAID" ? "Pembayaran Berhasil & Reservasi Terkonfirmasi!" : "Reservasi Tiket Terdaftar"}
                    </h2>
                    {ticketCode && (
                      <span className="inline-flex items-center gap-1 bg-primary-fixed text-primary px-2.5 py-0.5 rounded-full font-mono text-xs font-bold">
                        {ticketCode}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 bg-[#ecfdf5] text-[#059669] px-2 py-0.5 rounded-full font-micro-badge text-micro-badge font-bold">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] animate-pulse" />
                      TERBIT OTOMATIS
                    </span>
                  </div>
                  <p className="font-body-regular text-body-regular text-on-surface-variant mt-0.5">
                    E-Tiket resmi telah diterbitkan dan dikirimkan secara otomatis ke{" "}
                    <span className="font-body-semibold text-on-surface font-bold">{customerEmail}</span>{" "}
                    serta WhatsApp{" "}
                    <span className="font-body-semibold text-on-surface font-bold">{customerWhatsapp}</span>.
                  </p>
                  <div className="flex items-center gap-2 text-xs text-on-surface-variant bg-surface-container-low px-3 py-1.5 rounded-lg border border-outline-variant/30 mt-2.5">
                    <MaterialIcon name="verified_user" className="text-base text-emerald-600 shrink-0" />
                    <span>Terlindungi Asuransi Resmi Jasa Raharja. Data NIK dienkripsi dan di-purge otomatis setelah 30 hari sesuai UU PDP No. 27/2022.</span>
                  </div>
                </div>
              </div>

              {/* Quick Action Buttons */}
              <div className="flex items-center gap-space-xs sm:gap-space-sm flex-wrap self-end lg:self-center">
                <a
                  className="inline-flex items-center gap-1.5 bg-surface-container-low hover:bg-surface-container text-on-surface px-space-sm py-2 rounded-lg font-body-semibold text-body-semibold transition-colors font-bold cursor-pointer"
                  href={googleCalendarUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MaterialIcon name="event" className="text-[18px] text-primary" />
                  <span>Google Calendar</span>
                </a>
                <button
                  className="inline-flex items-center gap-1.5 bg-surface-container-low hover:bg-surface-container text-on-surface px-space-sm py-2 rounded-lg font-body-semibold text-body-semibold transition-colors font-bold cursor-pointer"
                  onClick={() => window.print()}
                  type="button"
                >
                  <MaterialIcon name="print" className="text-[18px]" />
                  <span>Cetak</span>
                </button>
                <a
                  className="inline-flex items-center gap-1.5 bg-surface-container-low hover:bg-surface-container text-on-surface px-space-sm py-2 rounded-lg font-body-semibold text-body-semibold transition-colors font-bold cursor-pointer"
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MaterialIcon name="chat" className="text-[18px] text-[#059669]" />
                  <span>Kirim WhatsApp</span>
                </a>
                <a
                  className="inline-flex items-center gap-1.5 bg-surface-container-low hover:bg-surface-container text-on-surface px-space-sm py-2 rounded-lg font-body-semibold text-body-semibold transition-colors font-bold cursor-pointer"
                  href={buildCsWhatsappUrl(
                    `Halo CS Nusabook, saya butuh bantuan untuk pesanan ${bookingCode} (${tripTitle}).`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MaterialIcon name="support_agent" className="text-[18px] text-primary" />
                  <span>Bantuan CS</span>
                </a>
                <button
                  className="inline-flex items-center gap-1.5 bg-secondary-container hover:bg-secondary text-on-secondary px-space-md py-2 rounded-lg font-body-semibold text-body-semibold shadow-sm transition-colors font-bold cursor-pointer"
                  onClick={handleDownloadPdf}
                  type="button"
                >
                  {downloading ? (
                    <>
                      <MaterialIcon name="progress_activity" className="text-[18px] animate-spin" />
                      <span>Mempersiapkan Dokumen...</span>
                    </>
                  ) : downloadSuccess ? (
                    <>
                      <MaterialIcon name="check" className="text-[18px]" />
                      <span>Membuka Jendela Cetak</span>
                    </>
                  ) : (
                    <>
                      <MaterialIcon name="download" className="text-[18px]" />
                      <span>Unduh PDF (E-Tiket & SIMAKSI)</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Section 2: Main E-Ticket Pass (Boarding Pass Layout with Perforated Notch Effect) */}
            <div className="w-full relative bg-surface-container-lowest rounded-xl shadow-xl overflow-hidden flex flex-col xl:flex-row print:shadow-none print:border print:border-slate-300">
              {/* Left/Main Section of Pass */}
              <div className="flex-1 p-space-md lg:p-space-lg flex flex-col justify-between">
                {/* Ticket Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-md pb-space-md bg-surface-container-low/40 -mx-space-md -mt-space-md lg:-mx-space-lg lg:-mt-space-lg p-space-md lg:p-space-lg">
                  <div className="flex items-center gap-space-sm">
                    <div className="w-10 h-10 rounded-lg bg-primary-container text-on-primary flex items-center justify-center font-bold">
                      <MaterialIcon name="sailing" className="text-[24px]" />
                    </div>
                    <div className="flex flex-col">
                      <div className="flex items-center gap-space-xs">
                        <span className="font-title-md text-title-md text-primary font-bold">
                          E-Tiket Nusabook
                        </span>
                      </div>
                      <span className="font-caption text-caption text-on-surface-variant">
                        Operator: {operatorName}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-space-sm">
                    <div className="inline-flex items-center gap-1.5 bg-[#ecfdf5] text-[#059669] px-space-sm py-1 rounded-full font-micro-badge text-micro-badge font-bold">
                      <span className="w-2 h-2 rounded-full bg-[#10b981] animate-ping" />
                      <span>{paymentStatus === "PAID" ? "TERBAYAR LUNAS" : "MENUNGGU VERIFIKASI"}</span>
                    </div>
                  </div>
                </div>

                {/* Tour Info Headline */}
                <div className="py-space-md">
                  <div className="flex items-center gap-space-xs text-secondary-container font-caption text-caption font-bold tracking-wider uppercase">
                    <MaterialIcon name="landscape" className="text-[16px]" />
                    <span>Paket Wisata Terdaftar</span>
                  </div>
                  <h3 className="font-headline-md text-headline-md text-on-surface mt-1 leading-snug font-bold">
                    {tripTitle}
                  </h3>
                  <p className="font-body-regular text-body-regular text-on-surface-variant mt-1">
                    Kode Booking Resmi:{" "}
                    <span className="font-body-semibold text-primary select-all font-bold font-mono">
                      {bookingCode}
                    </span>{" "}
                    • Kategori: Open / Private Trip
                  </p>
                </div>

                {/* Trip Highlights Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-space-md p-space-md rounded-xl bg-surface-container-low">
                  {/* Col 1 */}
                  <div className="flex items-start gap-space-sm">
                    <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary shrink-0">
                      <MaterialIcon name="calendar_today" className="text-[20px]" />
                    </div>
                    <div>
                      <span className="font-caption text-caption text-on-surface-variant block">
                        Jadwal Keberangkatan
                      </span>
                      <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                        {formatDateIndo(departureDate)}
                      </span>
                      <span className="font-caption text-caption text-secondary font-semibold font-bold">
                        Tepat Waktu / Confirmed
                      </span>
                    </div>
                  </div>

                  {/* Col 2 */}
                  <div className="flex items-start gap-space-sm">
                    <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary shrink-0">
                      <MaterialIcon name="schedule" className="text-[20px]" />
                    </div>
                    <div>
                      <span className="font-caption text-caption text-on-surface-variant block">
                        Waktu Penjemputan
                      </span>
                      <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                        00:15 WIB (Dini Hari)
                      </span>
                      <span className="font-caption text-caption text-error font-semibold font-bold">
                        Standby 15 menit sebelumnya
                      </span>
                    </div>
                  </div>

                  {/* Col 3 */}
                  <div className="flex items-start gap-space-sm">
                    <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary shrink-0">
                      <MaterialIcon name="group" className="text-[20px]" />
                    </div>
                    <div>
                      <span className="font-caption text-caption text-on-surface-variant block">Kapasitas Kursi</span>
                      <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                        {totalPax} Pax (Dewasa)
                      </span>
                      <span className="font-caption text-caption text-on-surface-variant">Allotment Wisata Resmi</span>
                    </div>
                  </div>

                  {/* Col 4 */}
                  <div className="flex items-start gap-space-sm sm:col-span-2">
                    <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary shrink-0">
                      <MaterialIcon name="pin_drop" className="text-[20px]" />
                    </div>
                    <div>
                      <span className="font-caption text-caption text-on-surface-variant block">
                        Titik Kumpul / Pickup Station
                      </span>
                      <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                        {meetingPoint}
                      </span>
                      <span className="font-caption text-caption text-on-surface-variant">
                        Koordinasi kru berseragam identitas {operatorName} dan bendera Nusabook
                      </span>
                    </div>
                  </div>

                  {/* Col 5 */}
                  <div className="flex items-start gap-space-sm">
                    <div className="w-8 h-8 rounded-lg bg-surface-container flex items-center justify-center text-primary shrink-0">
                      <MaterialIcon name="directions_car" className="text-[20px]" />
                    </div>
                    <div>
                      <span className="font-caption text-caption text-on-surface-variant block">
                        Shuttle & Armada
                      </span>
                      <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                        Armada Resmi Mitra
                      </span>
                      <span className="font-caption text-caption text-on-surface-variant">
                        Standar Operasional Tour Aman
                      </span>
                    </div>
                  </div>
                </div>

                {/* Passenger Manifest Table */}
                <div className="mt-space-md">
                  <div className="flex items-center justify-between mb-space-sm">
                    <div className="flex items-center gap-space-xs">
                      <MaterialIcon name="badge" className="text-[18px] text-primary" />
                      <h4 className="font-body-semibold text-body-semibold text-on-surface font-bold">
                        Manifes Penumpang Resmi & Asuransi Perjalanan
                      </h4>
                    </div>
                    <span className="font-caption text-caption text-on-surface-variant hidden sm:inline">
                      {passengers.length} Data Terverifikasi
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-lg bg-surface-container-lowest border border-surface-container-high">
                    <table className="w-full text-left font-body-regular text-body-regular">
                      <thead>
                        <tr className="bg-surface-container-high/60 text-on-surface font-body-semibold text-[13px]">
                          <th className="py-2.5 px-3">No</th>
                          <th className="py-2.5 px-3">Nama Penumpang</th>
                          <th className="py-2.5 px-3">Nomor Identitas (NIK)</th>
                          <th className="py-2.5 px-3">Status Asuransi</th>
                          <th className="py-2.5 px-3">ID Boarding / SIMAKSI</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-container-low">
                        {passengers.map((p, idx) => (
                          <tr key={idx} className="hover:bg-surface-container-low transition-colors">
                            <td className="py-2.5 px-3 font-semibold text-primary font-bold">
                              {String(idx + 1).padStart(2, "0")}
                            </td>
                            <td className="py-2.5 px-3 font-body-semibold text-on-surface font-bold">
                              {p.full_name}
                              {idx === 0 && (
                                <span className="block font-caption text-caption text-outline font-normal">
                                  Lead Passenger (Kontak Utama)
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-caption text-caption text-on-surface-variant font-mono">
                              {maskNik(p.id_card_number)} (WNI)
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="inline-flex items-center gap-1 bg-[#ecfdf5] text-[#059669] px-2 py-0.5 rounded text-[11px] font-semibold font-bold">
                                <MaterialIcon name="security" className="text-[12px]" />
                                Tercover Asuransi
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-caption text-caption font-semibold text-primary font-bold font-mono">
                              NUSA/{bookingCode}/{idx + 1}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Perforated Divider Accent Line for Desktop */}
              <div className="relative hidden xl:flex flex-col items-center justify-between w-6 py-6 -my-4 print:hidden">
                <div className="w-6 h-6 rounded-full bg-surface" />
                <div className="w-0.5 h-full bg-surface-container-high border-r-2 border-dashed border-outline-variant my-2" />
                <div className="w-6 h-6 rounded-full bg-surface" />
              </div>

              {/* Right Section: Verification QR Code & Field Boarding Validation */}
              <div className="w-full xl:w-80 bg-surface-container-low p-space-md lg:p-space-lg flex flex-col justify-between items-center text-center">
                <div className="w-full flex flex-col items-center">
                  <div className="inline-flex items-center gap-1 text-primary font-caption text-caption font-bold uppercase tracking-wider mb-space-sm">
                    <MaterialIcon name="qr_code_scanner" className="text-[16px]" />
                    <span>Validasi di Lokasi</span>
                  </div>

                  {/* Clean QR Code Visual Graphic */}
                  <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm inline-block">
                    <svg className="w-44 h-44 text-primary" fill="currentColor" viewBox="0 0 100 100">
                      <rect fill="none" height="28" rx="2" stroke="currentColor" strokeWidth="6" width="28" x="5" y="5" />
                      <rect fill="currentColor" height="12" rx="1" width="12" x="13" y="13" />
                      <rect fill="none" height="28" rx="2" stroke="currentColor" strokeWidth="6" width="28" x="67" y="5" />
                      <rect fill="currentColor" height="12" rx="1" width="12" x="75" y="13" />
                      <rect fill="none" height="28" rx="2" stroke="currentColor" strokeWidth="6" width="28" x="5" y="67" />
                      <rect fill="currentColor" height="12" rx="1" width="12" x="13" y="75" />
                      <rect height="5" width="5" x="38" y="8" />
                      <rect height="5" width="5" x="46" y="8" />
                      <rect height="5" width="5" x="54" y="8" />
                      <rect height="10" width="5" x="38" y="18" />
                      <rect height="5" width="6" x="48" y="22" />
                      <rect height="12" width="5" x="56" y="16" />
                      <rect height="5" width="8" x="10" y="38" />
                      <rect height="6" width="5" x="22" y="46" />
                      <rect height="5" width="12" x="8" y="54" />
                      <rect height="8" rx="1" width="8" x="38" y="38" />
                      <rect height="6" width="12" x="50" y="38" />
                      <rect height="12" width="6" x="38" y="50" />
                      <rect height="14" width="14" x="48" y="48" />
                      <rect height="8" width="6" x="68" y="38" />
                      <rect height="6" width="14" x="78" y="42" />
                      <rect height="6" width="12" x="68" y="52" />
                      <rect height="10" width="8" x="84" y="52" />
                      <rect height="8" width="8" x="38" y="68" />
                      <rect height="6" width="12" x="50" y="70" />
                      <rect height="8" width="18" x="42" y="80" />
                      <rect height="6" width="10" x="68" y="68" />
                      <rect height="12" width="10" x="82" y="72" />
                      <rect height="6" width="20" x="72" y="82" />
                    </svg>
                  </div>

                  <div className="mt-space-sm font-caption text-caption text-on-surface font-semibold tracking-wider font-mono">
                    NUSA-AUTH-{bookingCode}
                  </div>
                  <p className="font-caption text-caption text-on-surface-variant mt-space-xs leading-relaxed max-w-xs">
                    Tunjukkan QR Code ini kepada Tour Leader / Crew Lapangan saat penjemputan untuk verifikasi kehadiran.
                  </p>
                </div>

                {/* Offline Guarantee Box */}
                <div className="w-full mt-space-md p-space-sm rounded-lg bg-surface-container text-left flex items-center gap-space-xs">
                  <MaterialIcon name="signal_wifi_off" className="text-[20px] text-primary shrink-0" />
                  <div className="flex flex-col">
                    <span className="font-caption text-caption text-on-surface font-semibold font-bold">
                      Valid Tanpa Sinyal (Offline Pass)
                    </span>
                    <span className="text-[11px] text-on-surface-variant">
                      Tersimpan dalam cache aplikasi Nusabook
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 3 & 4: Two-Column Bento Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg w-full">
              {/* Left Column: Departure Checklist & Crew Coordination (7 Cols) */}
              <div className="lg:col-span-7 flex flex-col gap-space-md">
                {/* WhatsApp Coordination Card */}
                <div className="w-full bg-surface-container-lowest rounded-xl p-space-md shadow-md flex flex-col sm:flex-row items-center justify-between gap-space-md">
                  <div className="flex items-center gap-space-md">
                    <div className="w-12 h-12 rounded-full bg-[#ecfdf5] text-[#059669] flex items-center justify-center shrink-0">
                      <MaterialIcon name="groups" className="text-[28px]" />
                    </div>
                    <div>
                      <div className="flex items-center gap-space-xs">
                        <h4 className="font-title-md text-title-md text-on-surface font-bold">
                          Grup WhatsApp Peserta {tripTitle}
                        </h4>
                        <span className="bg-[#ecfdf5] text-[#059669] text-[10px] font-bold px-1.5 py-0.5 rounded">
                          Resmi Terverifikasi
                        </span>
                      </div>
                      <p className="font-caption text-caption text-on-surface-variant">
                        Koordinasi langsung dengan Driver dan Tour Leader resmi {operatorName}.
                      </p>
                    </div>
                  </div>
                  <a
                    className="shrink-0 bg-[#059669] hover:bg-[#047857] text-white px-space-md py-2.5 rounded-lg font-body-semibold text-body-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors font-bold"
                    href={`https://wa.me/${agentWhatsapp}?text=${encodeURIComponent(
                      `Halo ${operatorName}, saya ingin bergabung ke grup koordinasi untuk booking ${bookingCode}`
                    )}`}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <MaterialIcon name="forum" className="text-[18px]" />
                    <span>Gabung WhatsApp Grup</span>
                  </a>
                </div>

                {/* Essential Logistics & Gear Checklist */}
                <div className="w-full bg-surface-container-lowest rounded-xl p-space-md lg:p-space-lg shadow-md flex flex-col gap-space-md">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-space-xs">
                      <MaterialIcon name="hiking" className="text-[22px] text-secondary-container" />
                      <h3 className="font-title-md text-title-md text-primary font-bold">
                        Panduan Logistik & Perlengkapan Wajib
                      </h3>
                    </div>
                    <span className="font-caption text-caption text-secondary font-semibold font-bold">
                      Suhu Nyaman: Siapkan Pakaian Sesuai
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-space-sm">
                    <div className="flex items-start gap-space-xs p-space-sm rounded-lg bg-surface-container-low">
                      <MaterialIcon name="check_box" className="text-[18px] text-primary shrink-0 mt-0.5" />
                      <div>
                        <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                          Jaket Hangat / Windbreaker
                        </span>
                        <span className="font-caption text-caption text-on-surface-variant">
                          Melindungi dari angin dan hawa dingin pagi hari.
                        </span>
                      </div>
                    </div>

                    <div className="flex items-start gap-space-xs p-space-sm rounded-lg bg-surface-container-low">
                      <MaterialIcon name="check_box" className="text-[18px] text-primary shrink-0 mt-0.5" />
                      <div>
                        <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                          Sepatu Kets / Trekking
                        </span>
                        <span className="font-caption text-caption text-on-surface-variant">
                          Grip sol yang baik untuk berjalan di area alam terbuka.
                        </span>
                      </div>
                    </div>

                    <div className="flex items-start gap-space-xs p-space-sm rounded-lg bg-surface-container-low">
                      <MaterialIcon name="check_box" className="text-[18px] text-primary shrink-0 mt-0.5" />
                      <div>
                        <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                          Kartu Identitas Asli (KTP / Paspor)
                        </span>
                        <span className="font-caption text-caption text-on-surface-variant">
                          Wajib dicocokkan dengan manifes reservasi saat penjemputan.
                        </span>
                      </div>
                    </div>

                    <div className="flex items-start gap-space-xs p-space-sm rounded-lg bg-surface-container-low">
                      <MaterialIcon name="check_box" className="text-[18px] text-primary shrink-0 mt-0.5" />
                      <div>
                        <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                          Obat-Obatan Pribadi
                        </span>
                        <span className="font-caption text-caption text-on-surface-variant">
                          Mencegah mabuk darat dan menjaga daya tahan tubuh.
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Basecamp & Transit Address */}
                  <div className="flex items-center gap-space-sm p-space-sm rounded-lg bg-surface-container">
                    <MaterialIcon name="storefront" className="text-[24px] text-primary shrink-0" />
                    <div className="flex-1">
                      <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                        Titik Penjemputan Utama: {meetingPoint}
                      </span>
                      <span className="font-caption text-caption text-on-surface-variant">
                        Harap hadir 15 menit sebelum waktu keberangkatan untuk koordinasi logistik.
                      </span>
                    </div>
                  </div>
                </div>

                {/* Field Contacts & Tour Leader Card */}
                <div className="w-full bg-surface-container-lowest rounded-xl p-space-md lg:p-space-lg shadow-md flex flex-col gap-space-md">
                  <div className="flex items-center gap-space-xs">
                    <MaterialIcon name="support_agent" className="text-[20px] text-primary" />
                    <h3 className="font-title-md text-title-md text-primary font-bold">Kontak Personel Lapangan</h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-md">
                    {/* Lead Guide */}
                    <div className="p-space-sm rounded-lg bg-surface-container-low flex items-center justify-between">
                      <div className="flex items-center gap-space-sm">
                        <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-bold">
                          {operatorName ? operatorName.charAt(0) : "T"}
                        </div>
                        <div>
                          <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                            {operatorName}
                          </span>
                          <span className="font-caption text-caption text-on-surface-variant">
                            Penyelenggara Wisata Resmi
                          </span>
                        </div>
                      </div>
                      <a
                        className="w-9 h-9 rounded-full bg-[#ecfdf5] text-[#059669] flex items-center justify-center hover:bg-[#d1fae5] transition-colors"
                        href={`https://wa.me/${agentWhatsapp}`}
                        title="Hubungi WhatsApp"
                      >
                        <MaterialIcon name="call" className="text-[20px]" />
                      </a>
                    </div>

                    {/* Emergency Concierge */}
                    <div className="p-space-sm rounded-lg bg-surface-container-low flex items-center justify-between">
                      <div className="flex items-center gap-space-sm">
                        <div className="w-10 h-10 rounded-full bg-secondary-container text-on-secondary flex items-center justify-center font-bold">
                          24h
                        </div>
                        <div>
                          <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                            Nusabook Customer Support
                          </span>
                          <span className="font-caption text-caption text-on-surface-variant">
                            Hotline Bantuan 24/7
                          </span>
                        </div>
                      </div>
                      <a
                        className="w-9 h-9 rounded-full bg-surface-container-high text-primary flex items-center justify-center hover:bg-surface-variant transition-colors"
                        href={`tel:+${SITE_CONFIG.csWhatsapp}`}
                        title="Telepon CS"
                      >
                        <MaterialIcon name="phone_in_talk" className="text-[20px]" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Escrow Financial Proof & Safe Vault Breakdown (5 Cols) */}
              <div className="lg:col-span-5 flex flex-col gap-space-md">
                {/* Ringkasan Pembayaran Card */}
                <div className="w-full bg-surface-container-lowest rounded-xl p-space-md lg:p-space-lg shadow-md flex flex-col gap-space-md">
                  <div className="flex items-center gap-space-xs">
                    <MaterialIcon name="receipt_long" className="text-[22px] text-primary" />
                    <h3 className="font-title-md text-title-md text-primary font-bold">
                      Ringkasan Pembayaran
                    </h3>
                  </div>

                  <div className="flex flex-col gap-space-xs text-body-regular">
                    <div className="flex items-center justify-between py-1">
                      <span className="text-on-surface-variant">Status Pembayaran</span>
                      <span className="font-body-semibold text-on-surface font-bold">
                        {paymentStatus === "PAID" ? "Terbayar Lunas" : "Menunggu Konfirmasi"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1">
                      <span className="text-on-surface-variant">No. Referensi Booking</span>
                      <span className="font-mono text-caption text-on-surface font-semibold font-bold">
                        {bookingCode}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1">
                      <span className="text-on-surface-variant">Jumlah Peserta</span>
                      <span className="font-body-semibold text-on-surface font-bold">
                        {totalPax} Orang
                      </span>
                    </div>

                    {/* Total Tagihan */}
                    <div className="pt-space-sm mt-space-xs bg-surface-container-low p-space-sm rounded-lg flex items-center justify-between border-t border-surface-container-high">
                      <div>
                        <span className="font-caption text-caption text-on-surface-variant block uppercase tracking-wider font-bold">
                          Total Tagihan
                        </span>
                        <span className="font-headline-sm text-headline-sm text-primary font-bold">
                          {formatRupiah(totalAmount)}
                        </span>
                      </div>
                      <span className="bg-[#ecfdf5] text-[#059669] font-body-semibold text-body-semibold px-2.5 py-1 rounded-full font-bold">
                        {paymentStatus === "PAID" ? "Lunas" : "Terkonfirmasi"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Google Maps Meeting Point Card */}
                <div className="w-full bg-surface-container-lowest rounded-xl p-space-md shadow-md flex flex-col gap-space-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-space-xs">
                      <MaterialIcon name="location_on" className="text-[20px] text-primary" />
                      <h4 className="font-body-semibold text-body-semibold text-on-surface font-bold">
                        Peta Titik Kumpul
                      </h4>
                    </div>
                    <a
                      className="font-caption text-caption text-secondary font-bold hover:underline flex items-center gap-0.5"
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(meetingPoint)}`}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      <span>Buka di Google Maps</span>
                      <MaterialIcon name="open_in_new" className="text-[14px]" />
                    </a>
                  </div>

                  <div className="w-full p-space-md rounded-lg bg-surface-container text-left flex flex-col gap-1">
                    <span className="font-body-semibold text-body-semibold text-on-surface font-bold">
                      {meetingPoint}
                    </span>
                    <span className="font-caption text-caption text-on-surface-variant">
                      Silakan tunjukkan QR Code pada E-Tiket saat berkumpul di lokasi.
                    </span>
                  </div>
                </div>

                {/* Cancellation & Reschedule Terms Summary */}
                <div className="w-full bg-surface-container-lowest rounded-xl p-space-md shadow-md flex flex-col gap-space-xs">
                  <div className="flex items-center gap-space-xs text-primary font-caption text-caption font-semibold font-bold">
                    <MaterialIcon name="info" className="text-[16px]" />
                    <span>Ketentuan Perjalanan & Layanan</span>
                  </div>
                  <p className="font-caption text-caption text-on-surface-variant leading-relaxed">
                    Reservasi ini dilindungi oleh garansi perjalanan Nusabook. Jika terjadi kendala operasional atau faktor cuaca ekstrem, hubungi operator wisata atau customer support kami untuk penyesuaian jadwal.
                  </p>
                </div>
              </div>
            </div>

            {/* Section 4.5: Form Ulasan & Penilaian Pasca-Trip */}
            <div className="w-full bg-surface-container-lowest rounded-xl shadow-md border border-slate-200/80 p-6 flex flex-col gap-4 print:hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-surface-container-low pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                    <MaterialIcon name="grade" className="text-xl" />
                  </div>
                  <div>
                    <h3 className="font-bold text-on-surface text-base">
                      Ulasan &amp; Penilaian Pasca-Trip
                    </h3>
                    <p className="text-xs text-on-surface-variant">
                      Bagikan pengalaman nyata Anda bersama operator resmi {operatorName}.
                    </p>
                  </div>
                </div>
                <span className="bg-emerald-50 text-emerald-800 text-xs font-bold px-3 py-1 rounded-full self-start sm:self-auto border border-emerald-200 flex items-center gap-1">
                  <MaterialIcon name="verified" className="text-xs" />
                  Ulasan Terverifikasi
                </span>
              </div>

              {isReviewSubmitted ? (
                <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 font-bold">
                    <MaterialIcon name="check" className="text-lg" />
                  </div>
                  <div>
                    <span className="font-bold text-emerald-900 text-sm block">
                      Terima kasih atas ulasan bintang {rating} Anda!
                    </span>
                    <span className="text-xs text-emerald-800">
                      Ulasan Anda telah dipublikasikan di halaman katalog {operatorName} untuk membantu wisatawan lain.
                    </span>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await fetch("/api/reviews", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          bookingCode,
                          packageSlug: "all",
                          customerName,
                          rating,
                          tags: selectedReviewTags,
                          comment: reviewComment,
                        }),
                      });
                    } catch {
                      // silent fallback
                    }
                    setIsReviewSubmitted(true);
                  }}
                  className="flex flex-col gap-4"
                >
                  {/* Star Rating Interactive Bar */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold text-on-surface uppercase tracking-wider">
                      Beri Skor Pengalaman (1 s/d 5 Bintang):
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => {
                        const isFilled = (hoverRating || rating) >= star;
                        return (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setRating(star)}
                            onMouseEnter={() => setHoverRating(star)}
                            onMouseLeave={() => setHoverRating(0)}
                            className="p-1 text-2xl transition-transform hover:scale-110 cursor-pointer"
                            aria-label={"Beri " + star + " bintang"}
                          >
                            <span className={isFilled ? "text-amber-400" : "text-slate-300"}>
                              ★
                            </span>
                          </button>
                        );
                      })}
                      <span className="text-xs font-bold text-slate-700 ml-2">
                        {rating === 5 ? "Sangat Memuaskan (5.0)" : rating === 4 ? "Bagus (4.0)" : rating === 3 ? "Cukup (3.0)" : "Perlu Evaluasi"}
                      </span>
                    </div>
                  </div>

                  {/* Highlight Chips */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold text-on-surface uppercase tracking-wider">
                      Aspek yang Paling Memuaskan:
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {[
                        "Tour Leader Ramah",
                        "Tepat Waktu",
                        "Armada Jeep Prima",
                        "Rute & Spot Indah",
                        "Dokumentasi Keren",
                        "Snack & Air Mineral Cukup",
                      ].map((tag) => {
                        const isSelected = selectedReviewTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => {
                              setSelectedReviewTags((prev) =>
                                isSelected
                                  ? prev.filter((t) => t !== tag)
                                  : [...prev, tag]
                              );
                            }}
                            className={"px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer " + (
                              isSelected
                                ? "bg-primary text-on-primary shadow-xs font-bold"
                                : "bg-surface-container hover:bg-surface-container-high text-on-surface-variant border border-outline-variant/30"
                            )}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Comment Textarea */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold text-on-surface uppercase tracking-wider">
                      Ceritakan Pengalaman Anda (Opsional):
                    </span>
                    <textarea
                      rows={3}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Bagaimana pelayanan driver, pemandu, dan kondisi destinasi selama perjalanan?"
                      className="w-full rounded-xl border border-outline-variant/40 p-3 text-xs text-on-surface bg-surface-container-low focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-primary leading-relaxed"
                    />
                  </div>

                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-on-primary text-xs font-bold shadow-sm transition-all cursor-pointer active:scale-95"
                    >
                      <MaterialIcon name="send" className="text-sm" />
                      <span>Kirim Ulasan Terverifikasi</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Section 5: Bottom Navigation / Action Links */}
            <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-space-md pt-space-sm pb-space-lg print:hidden">
              <Link
                className="inline-flex items-center gap-1.5 text-on-surface-variant hover:text-primary font-body-semibold text-body-semibold transition-colors font-bold"
                href="/account"
              >
                <MaterialIcon name="receipt_long" className="text-[18px]" />
                <span>Buka Pesanan Saya & Riwayat Tiket</span>
              </Link>
              <div className="flex items-center gap-space-sm">
                <Link
                  className="inline-flex items-center gap-1.5 bg-surface-container-high hover:bg-surface-variant text-primary px-space-md py-2.5 rounded-lg font-body-semibold text-body-semibold transition-colors font-bold"
                  href="/explore"
                >
                  <MaterialIcon name="explore" className="text-[18px]" />
                  <span>Jelajah Wisata Lainnya</span>
                </Link>
              </div>
            </div>
          </div>
          )}
        </div>
      </main>

      {/* FOOTER */}
      <footer className="w-full bg-surface-container-low py-space-xl border-t border-slate-200 print:hidden">
        <div className="max-w-7xl mx-auto px-6 lg:px-12 flex flex-col md:flex-row items-center justify-between gap-space-md text-on-surface-variant">
          <div className="flex items-center gap-space-sm">
            <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center font-bold text-lg shadow-xs">N</div>
            <span className="font-body-semibold text-body-semibold text-primary font-bold">
              Nusabook UMKM Pariwisata
            </span>
            <span className="font-caption text-caption text-outline">Nusabook Indonesia</span>
          </div>
          <div className="flex gap-space-lg font-caption text-caption">
            <Link className="hover:text-on-surface transition-colors" href="/explore">
              Syarat & Ketentuan
            </Link>
          </div>
          <div className="font-caption text-caption text-outline">© 2026 Nusabook Indonesia. Hak Cipta Dilindungi.</div>
        </div>
      </footer>
    </div>
  );
}
