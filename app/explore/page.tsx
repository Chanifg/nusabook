"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import { MaterialIcon } from "@/components/ui/icon";
import { BookingRetrieveModal } from "@/components/marketplace/booking-retrieve-modal";
import { buildCsWhatsappUrl } from "@/lib/config/site";
import { formatLocalDateKey } from "@/lib/date-utils";
import {
  getCustomerSession,
  clearCustomerSession,
  type CustomerProfileSession,
} from "@/lib/customer-session";

const MONTH_NAMES = [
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
const DAY_LABELS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}
function isInRange(d: Date, start: Date | null, end: Date | null) {
  if (!start || !end) return false;
  const t = d.getTime();
  const s = new Date(start);
  s.setHours(0, 0, 0, 0);
  const e = new Date(end);
  e.setHours(23, 59, 59, 999);
  return t >= s.getTime() && t <= e.getTime();
}
function formatShort(d: Date) {
  return `${d.getDate()} ${MONTH_NAMES[d.getMonth()].slice(0, 3)}`;
}

const HERO_SLIDES = [
  {
    id: 1,
    url: "/images/trips/bromo-sunrise.jpg",
    title: "Gunung Bromo & Savana Teletubbies",
    location: "Malang & Probolinggo, Jawa Timur",
    badge: "DESTINASI TERPOPULER",
  },
  {
    id: 2,
    url: "/images/trips/labuan-bajo-padar.jpg",
    title: "Labuan Bajo & Taman Nasional Komodo",
    location: "Nusa Tenggara Timur",
    badge: "LIVEABOARD PHINISI",
  },
  {
    id: 3,
    url: "/images/trips/nusa-penida-kelingking.jpg",
    title: "Eksplorasi Nusa Penida & Kelingking Beach",
    location: "Klungkung, Bali",
    badge: "ISLAND DAY TOUR",
  },
  {
    id: 4,
    url: "/images/trips/kawah-ijen-bluefire.jpg",
    title: "Kawah Ijen Blue Fire & Savana Baluran",
    location: "Banyuwangi, Jawa Timur",
    badge: "MIDNIGHT TOUR",
  },
];

interface ExplorePackage {
  id: string;
  title: string;
  slug: string;
  category: "open_trip" | "private_trip" | "liveaboard" | "midnight";
  categoryLabel: string;
  durationDays: number;
  durationNights: number;
  durationLabel: string;
  destinationCity: string;
  locationDetails: string;
  thumbnailUrl: string;
  thumbnailAlt: string;
  agentName: string;
  agentSlug: string;
  isVerified: boolean;
  nextDepartureDate: string;
  departureDateRaw?: string;
  scheduleDates?: string[];
  facilitiesIncluded?: string[];
  originalPrice?: number;
  pricePerPax: number;
  priceNote?: string;
  totalQuota: number;
  availableQuota: number;
  isSoldOut?: boolean;
  quotaStatus: "urgent" | "safe" | "warning";
  quotaLabel: string;
  quotaBadge: string;
  occupancyPercent: number;
  rating: number;
  reviewCount: number;
  vehicleType: string;
  facility: string;
}

function normalizeCatalogRows(rawRows: any[]): ExplorePackage[] {
  return rawRows.map((item: any) => {
    const facilitiesIncluded: string[] = Array.isArray(item.facilitiesIncluded)
      ? item.facilitiesIncluded
      : [];
    const primaryDateRaw = item.departureDateRaw
      ? String(item.departureDateRaw).slice(0, 10)
      : "";
    const scheduleDates: string[] =
      Array.isArray(item.scheduleDates) && item.scheduleDates.length > 0
        ? item.scheduleDates.map((d: any) => String(d).slice(0, 10))
        : primaryDateRaw
          ? [primaryDateRaw]
          : [];

    return {
      id: String(item.id),
      slug: String(item.slug),
      title: String(item.title),
      category:
        item.category === "private_trip"
          ? "private_trip"
          : item.category === "liveaboard"
            ? "liveaboard"
            : item.category === "midnight"
              ? "midnight"
              : "open_trip",
      categoryLabel: String(item.categoryLabel || "Open Trip"),
      durationDays: Number(item.durationDays || 1),
      durationNights: Number(item.durationNights || 0),
      durationLabel: String(item.durationLabel || "1 Hari"),
      destinationCity: String(item.destinationCity || ""),
      locationDetails: String(item.locationDetails || item.destinationCity || ""),
      thumbnailUrl: String(
        item.thumbnailUrl || "/images/trips/merapi-jeep-lava.jpg"
      ),
      thumbnailAlt: String(item.thumbnailAlt || item.title || "Paket Wisata"),
      agentName: String(item.agentName || "Mitra Nusabook"),
      agentSlug: String(item.agentSlug || ""),
      isVerified: Boolean(item.isVerified),
      nextDepartureDate: String(item.nextDepartureDate || "-"),
      departureDateRaw: primaryDateRaw,
      scheduleDates,
      facilitiesIncluded,
      pricePerPax: Number(item.pricePerPax || 0),
      priceNote: "Harga Transparan",
      totalQuota: Number(item.totalQuota || 0),
      availableQuota: Number(item.availableQuota || 0),
      isSoldOut: Boolean(item.isSoldOut),
      quotaStatus:
        item.quotaStatus === "urgent"
          ? "urgent"
          : item.quotaStatus === "warning"
            ? "warning"
            : "safe",
      quotaLabel: String(item.quotaLabel || "Tersedia"),
      quotaBadge: item.isSoldOut
        ? "Kuota Penuh"
        : Number(item.availableQuota || 0) <= 3
          ? "Segera Berangkat"
          : "Jadwal Tersedia",
      occupancyPercent: Number(item.occupancyPercent || 0),
      rating: Number(item.rating || 5.0),
      reviewCount: Number(item.reviewCount || 0),
      vehicleType: String(
        item.vehicleType || facilitiesIncluded[0] || "Transportasi Wisata"
      ),
      facility: String(
        item.facility || facilitiesIncluded[1] || "Pemandu & Tiket Resmi"
      ),
    };
  });
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

interface MarketplaceExplorePageProps {
  initialCatalog?: any[];
}

export default function MarketplaceExplorePage({
  initialCatalog,
}: MarketplaceExplorePageProps = {}) {
  const hasInitialCatalog = Array.isArray(initialCatalog) && initialCatalog.length > 0;

  const [currentSlide, setCurrentSlide] = useState(0);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [customerSession, setCustomerSession] =
    useState<CustomerProfileSession | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [isTrackModalOpen, setIsTrackModalOpen] = useState(false);
  const [navigatingSlug, setNavigatingSlug] = useState<string | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);

  const resultsRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setCustomerSession(getCustomerSession());
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCity, setSelectedCity] = useState("all");
  const [paxCount, setPaxCount] = useState(1);
  const [selectedTripType, setSelectedTripType] = useState("");

  const today = new Date();
  const [calOpen, setCalOpen] = useState(false);
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth());
  const [dateStart, setDateStart] = useState<Date | null>(null);
  const [dateEnd, setDateEnd] = useState<Date | null>(null);
  const [hoverDate, setHoverDate] = useState<Date | null>(null);
  const calRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!calOpen) return;
    const handler = (e: MouseEvent) => {
      if (calRef.current && !calRef.current.contains(e.target as Node)) {
        setCalOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [calOpen]);

  const departureDateLabel =
    dateStart && dateEnd
      ? `${formatShort(dateStart)} s/d ${formatShort(dateEnd)}`
      : dateStart
        ? formatShort(dateStart)
        : "Pilih Jadwal";

  const calDays = useMemo(() => {
    const first = new Date(calYear, calMonth, 1).getDay();
    const last = new Date(calYear, calMonth + 1, 0).getDate();
    const days: (Date | null)[] = Array(first).fill(null);
    for (let d = 1; d <= last; d++) days.push(new Date(calYear, calMonth, d));
    return days;
  }, [calYear, calMonth]);

  function handleCalDayClick(d: Date) {
    if (!dateStart || (dateStart && dateEnd)) {
      setDateStart(d);
      setDateEnd(null);
    } else {
      if (d < dateStart) {
        setDateStart(d);
        setDateEnd(dateStart);
      } else {
        setDateEnd(d);
        setCalOpen(false);
      }
    }
  }

  const [verifiedOnly, setVerifiedOnly] = useState(true);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState(5000000);
  const [selectedDuration, setSelectedDuration] = useState("");
  const [selectedFacilities, setSelectedFacilities] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState("schedule");
  const ITEMS_PER_PAGE = 8;

  const toggleFacilityFilter = (keyword: string) => {
    setSelectedFacilities((prev) =>
      prev.includes(keyword)
        ? prev.filter((item) => item !== keyword)
        : [...prev, keyword]
    );
  };

  const resetAllFilters = () => {
    setSearchQuery("");
    setSelectedCity("all");
    setDateStart(null);
    setDateEnd(null);
    setPaxCount(1);
    setSelectedTripType("");
    setVerifiedOnly(false);
    setAvailableOnly(false);
    setUrgentOnly(false);
    setMaxPrice(5000000);
    setSelectedDuration("");
    setSelectedFacilities([]);
    setSortBy("schedule");
    setCurrentPage(1);
  };

  const handleSearchSubmit = () => {
    setCalOpen(false);
    setCurrentPage(1);
    if (resultsRef.current) {
      resultsRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchQuery,
    selectedCity,
    selectedTripType,
    maxPrice,
    availableOnly,
    urgentOnly,
    verifiedOnly,
    selectedDuration,
    dateStart,
    dateEnd,
    selectedFacilities,
    paxCount,
    sortBy,
  ]);

  const [catalogPackages, setCatalogPackages] = useState<ExplorePackage[]>(() =>
    hasInitialCatalog ? normalizeCatalogRows(initialCatalog!) : []
  );
  const [isLoadingPackages, setIsLoadingPackages] = useState<boolean>(
    !hasInitialCatalog
  );
  const [catalogError, setCatalogError] = useState<string>("");

  useEffect(() => {
    let active = true;
    async function fetchLiveCatalog() {
      if (!hasInitialCatalog) {
        setIsLoadingPackages(true);
      }
      setCatalogError("");
      try {
        const res = await fetch("/api/packages/quota", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || "Gagal memuat katalog paket wisata");
        }
        if (active && Array.isArray(data.catalog)) {
          setCatalogPackages(normalizeCatalogRows(data.catalog));
        }
      } catch (err: any) {
        if (active && !hasInitialCatalog) {
          setCatalogError(
            err?.message || "Gagal terhubung ke database katalog"
          );
        }
      } finally {
        if (active) setIsLoadingPackages(false);
      }
    }
    fetchLiveCatalog();
    return () => {
      active = false;
    };
  }, [hasInitialCatalog]);

  const filteredPackages = useMemo(() => {
    const startKey = dateStart ? formatLocalDateKey(dateStart) : "";
    const endKey = dateEnd ? formatLocalDateKey(dateEnd) : "";

    const result = [...catalogPackages].filter((pkg) => {
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesTitle = pkg.title.toLowerCase().includes(query);
        const matchesCity = pkg.destinationCity.toLowerCase().includes(query);
        const matchesAgent = pkg.agentName.toLowerCase().includes(query);
        const matchesLocation = (pkg.locationDetails || "")
          .toLowerCase()
          .includes(query);
        if (!matchesTitle && !matchesCity && !matchesAgent && !matchesLocation)
          return false;
      }

      if (selectedCity && selectedCity !== "all") {
        const cityMap: Record<string, string[]> = {
          magelang: ["magelang", "borobudur"],
          bromo: ["bromo", "malang", "probolinggo"],
          malang: ["malang", "surabaya", "bromo"],
          banyuwangi: ["banyuwangi", "ijen"],
          dieng: ["dieng", "wonosobo"],
          yogyakarta: ["yogyakarta", "jogja", "sleman"],
          "labuan bajo": ["labuan bajo", "komodo", "flores"],
          bali: ["bali", "nusa penida", "ubud", "denpasar"],
          jepara: ["jepara", "karimunjawa"],
          berau: ["berau", "derawan", "maratua"],
          "mlg-sby": ["malang", "surabaya", "bromo"],
          bwx: ["banyuwangi", "ijen"],
          "smg-jpr": ["semarang", "jepara", "karimunjawa"],
          lbj: ["labuan bajo", "komodo", "flores"],
          "yog-wsb": ["yogyakarta", "wonosobo", "dieng", "sleman"],
          dps: ["bali", "nusa penida", "ubud", "denpasar"],
        };
        const targets = cityMap[selectedCity.toLowerCase()] || [
          selectedCity.toLowerCase(),
        ];
        if (
          !targets.some(
            (c) =>
              pkg.destinationCity.toLowerCase().includes(c) ||
              pkg.title.toLowerCase().includes(c) ||
              (pkg.locationDetails || "").toLowerCase().includes(c)
          )
        ) {
          return false;
        }
      }

      if (selectedTripType) {
        if (selectedTripType === "open_trip" && pkg.category !== "open_trip")
          return false;
        if (
          selectedTripType === "private_trip" &&
          pkg.category !== "private_trip"
        )
          return false;
        if (selectedTripType === "multi_day" && pkg.durationDays < 2)
          return false;
      }

      if (maxPrice < 5000000 && pkg.pricePerPax > maxPrice) {
        return false;
      }

      if (availableOnly && pkg.availableQuota <= 0) return false;
      if (urgentOnly && pkg.availableQuota > 3) return false;
      if (verifiedOnly && !pkg.isVerified) return false;

      if (selectedDuration) {
        if (selectedDuration === "1d" && pkg.durationDays !== 1) return false;
        if (
          selectedDuration === "2d1n" &&
          !(pkg.durationDays === 2 && pkg.durationNights === 1)
        )
          return false;
        if (
          selectedDuration === "3d2n" &&
          !(pkg.durationDays === 3 && pkg.durationNights === 2)
        )
          return false;
        if (selectedDuration === "4d3n" && pkg.durationDays < 4) return false;
      }

      if (startKey) {
        const candidateDates =
          pkg.scheduleDates && pkg.scheduleDates.length > 0
            ? pkg.scheduleDates
            : pkg.departureDateRaw
              ? [pkg.departureDateRaw]
              : [];
        if (candidateDates.length > 0) {
          const matchesDateRange = endKey
            ? candidateDates.some((dt) => dt >= startKey && dt <= endKey)
            : candidateDates.some((dt) => dt >= startKey);
          if (!matchesDateRange) return false;
        }
      }

      if (selectedFacilities.length > 0) {
        const joinedFacilities = (pkg.facilitiesIncluded || [])
          .join(" ")
          .toLowerCase();
        const matchesAll = selectedFacilities.every(
          (kw) =>
            joinedFacilities.includes(kw.toLowerCase()) ||
            pkg.title.toLowerCase().includes(kw.toLowerCase())
        );
        if (!matchesAll) return false;
      }

      if (paxCount > 1 && pkg.availableQuota < paxCount) {
        return false;
      }

      return true;
    });

    if (sortBy === "price_asc") {
      result.sort((a, b) => a.pricePerPax - b.pricePerPax);
    } else if (sortBy === "rating") {
      result.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else if (sortBy === "quota") {
      result.sort((a, b) => b.availableQuota - a.availableQuota);
    } else if (sortBy === "schedule") {
      result.sort((a, b) =>
        String(a.departureDateRaw || "").localeCompare(
          String(b.departureDateRaw || "")
        )
      );
    }

    return result;
  }, [
    catalogPackages,
    searchQuery,
    selectedCity,
    selectedTripType,
    maxPrice,
    availableOnly,
    urgentOnly,
    verifiedOnly,
    selectedDuration,
    dateStart,
    dateEnd,
    selectedFacilities,
    paxCount,
    sortBy,
  ]);

  return (
    <div className="bg-surface font-body-regular text-on-surface antialiased min-h-screen flex flex-col">
      {/* HEADER ALA TRAVELOKA (MODE TAMU VS PELANGGAN LOGIN) */}
      <header
        className={`fixed top-0 w-full z-50 transition-all duration-300 ${
          isScrolled || isMobileMenuOpen
            ? "bg-surface/95 backdrop-blur-xl shadow-[0_1px_8px_rgba(0,0,0,0.06)] border-b border-outline-variant/15"
            : "bg-transparent shadow-none border-b border-transparent"
        }`}
      >
        <div className="h-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 flex items-center justify-between gap-3">
          {/* LEFT: Brand + Primary Public Nav */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            <Link className="flex items-center gap-space-xs" href="/">
              <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center font-bold text-lg shadow-sm">
                N
              </div>
              <span
                className={`font-headline-sm text-headline-sm font-bold transition-colors ${
                  isScrolled || isMobileMenuOpen
                    ? "text-primary"
                    : "text-white drop-shadow-sm"
                }`}
              >
                Nusabook
              </span>
            </Link>

            <button
              type="button"
              onClick={handleSearchSubmit}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold transition-all shadow-sm cursor-pointer"
            >
              <MaterialIcon name="explore" className="text-[14px]" />
              <span>Jelajah Wisata</span>
            </button>

            <button
              type="button"
              onClick={() => setIsTrackModalOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-sm cursor-pointer ${
                isScrolled || isMobileMenuOpen
                  ? "bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200"
                  : "bg-white/20 hover:bg-white/30 text-white backdrop-blur-md border border-white/30"
              }`}
              title="Cek status pesanan atau unduh E-Tiket tanpa login"
            >
              <MaterialIcon name="confirmation_number" className="text-sm" />
              <span>Cek Pesanan</span>
            </button>

            <Link
              href="/register?role=agent"
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-sm ${
                isScrolled || isMobileMenuOpen
                  ? "bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200"
                  : "bg-white/15 hover:bg-white/25 text-white backdrop-blur-md border border-white/25"
              }`}
              title="Daftarkan usaha tour & travel Anda sebagai Mitra Resmi"
            >
              <MaterialIcon name="handshake" className="text-sm" />
              <span>Gabung Mitra</span>
            </Link>
          </div>

          {/* RIGHT: Guest Auth Buttons (Masuk / Daftar) OR Logged-in Customer Profile */}
          <div className="flex items-center gap-2">
            {customerSession ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsProfileOpen(!isProfileOpen)}
                  aria-haspopup="menu"
                  aria-expanded={isProfileOpen}
                  className={`flex items-center gap-space-sm pl-space-xs cursor-pointer p-1.5 rounded-xl transition-colors ${
                    isScrolled || isMobileMenuOpen
                      ? "hover:bg-surface-container-low text-on-surface"
                      : "hover:bg-white/15 text-white"
                  }`}
                >
                  <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary font-bold text-xs flex items-center justify-center shadow-sm">
                    {customerSession.fullName.charAt(0).toUpperCase()}
                  </div>
                  <div className="hidden sm:flex flex-col text-left">
                    <span
                      className={`font-body-semibold text-body-semibold leading-tight font-bold ${
                        isScrolled || isMobileMenuOpen
                          ? "text-on-surface"
                          : "text-white drop-shadow-xs"
                      }`}
                    >
                      {customerSession.fullName}
                    </span>
                    <span
                      className={`font-caption text-caption ${
                        isScrolled || isMobileMenuOpen
                          ? "text-outline"
                          : "text-white/75"
                      }`}
                    >
                      Akun Wisatawan
                    </span>
                  </div>
                  <MaterialIcon
                    name="expand_more"
                    className={`text-lg transition-transform duration-200 ${
                      isProfileOpen ? "rotate-180" : ""
                    } ${
                      isScrolled || isMobileMenuOpen
                        ? "text-on-surface-variant"
                        : "text-white/80"
                    }`}
                  />
                </button>

                {isProfileOpen && (
                  <div className="absolute right-0 mt-2 w-60 bg-surface-container-lowest rounded-xl shadow-xl border border-outline-variant/20 py-2 z-50 text-xs text-on-surface">
                    <div className="px-4 py-2.5 border-b border-outline-variant/15">
                      <p className="font-body-semibold text-on-surface font-bold text-xs">
                        {customerSession.fullName}
                      </p>
                      <p className="text-on-surface-variant text-[11px] truncate">
                        {customerSession.email}
                      </p>
                    </div>
                    <div className="py-1">
                      <Link
                        href="/account"
                        onClick={() => setIsProfileOpen(false)}
                        className="flex items-center gap-2.5 px-4 py-2.5 text-on-surface hover:bg-surface-container-low font-body-semibold transition-colors font-bold"
                      >
                        <MaterialIcon
                          name="confirmation_number"
                          className="text-base text-primary"
                        />
                        <span>Pesanan &amp; Akun Saya</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          clearCustomerSession();
                          setCustomerSession(null);
                          setIsProfileOpen(false);
                        }}
                        className="w-full text-left flex items-center gap-2.5 px-4 py-2.5 text-error font-body-semibold hover:bg-error-container/20 transition-colors cursor-pointer"
                      >
                        <MaterialIcon name="logout" className="text-base text-error" />
                        <span>Keluar</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link
                  href="/login"
                  className={`hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                    isScrolled || isMobileMenuOpen
                      ? "border border-primary/25 text-primary hover:bg-primary/5"
                      : "border border-white/60 text-white hover:bg-white/15 backdrop-blur-xs"
                  }`}
                >
                  <MaterialIcon name="person" className="text-sm" />
                  <span>Masuk</span>
                </Link>
                <Link
                  href="/register"
                  className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-secondary-container hover:bg-[#e07106] text-white text-xs font-bold shadow-sm transition-all"
                >
                  <span>Daftar</span>
                </Link>
              </>
            )}

            {/* Mobile Hamburger Toggle */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen((v) => !v)}
              aria-label="Buka menu navigasi"
              aria-expanded={isMobileMenuOpen}
              className={`sm:hidden w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                isScrolled || isMobileMenuOpen
                  ? "text-on-surface hover:bg-surface-container"
                  : "text-white hover:bg-white/15"
              }`}
            >
              <MaterialIcon
                name={isMobileMenuOpen ? "close" : "menu"}
                className="text-xl"
              />
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        {isMobileMenuOpen && (
          <div className="sm:hidden bg-surface border-t border-outline-variant/20 px-4 py-3 space-y-2 shadow-lg">
            <button
              type="button"
              onClick={() => {
                setIsMobileMenuOpen(false);
                setIsTrackModalOpen(true);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-surface-container-low text-on-surface text-xs font-bold text-left cursor-pointer"
            >
              <MaterialIcon name="confirmation_number" className="text-base text-primary" />
              <span>Cek Pesanan &amp; E-Tiket</span>
            </button>
            <Link
              href="/register?role=agent"
              onClick={() => setIsMobileMenuOpen(false)}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold"
            >
              <MaterialIcon name="handshake" className="text-base text-amber-700" />
              <span>Gabung Jadi Mitra Travel</span>
            </Link>
            {!customerSession && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link
                  href="/login"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="py-2.5 rounded-xl border border-primary/30 text-primary text-xs font-bold text-center"
                >
                  Masuk
                </Link>
                <Link
                  href="/register"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="py-2.5 rounded-xl bg-secondary-container text-white text-xs font-bold text-center"
                >
                  Daftar
                </Link>
              </div>
            )}
          </div>
        )}
      </header>

      {/* MAIN CONTENT */}
      <main className="w-full bg-surface min-h-[calc(100vh-14rem)] flex-1">
        <div className="flex flex-col w-full">
          {/* HERO BANNER SECTION */}
          <section className="relative w-full">
            <div className="w-full h-80 sm:h-96 lg:h-[430px] relative bg-cover bg-center overflow-hidden">
              {HERO_SLIDES.map((slide, idx) => {
                const isActive = currentSlide === idx;
                return (
                  <div
                    key={slide.id}
                    className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${
                      isActive ? "opacity-100 z-10" : "opacity-0 z-0 pointer-events-none"
                    }`}
                  >
                    <img
                      src={slide.url}
                      alt={slide.title}
                      loading={idx === 0 ? "eager" : "lazy"}
                      decoding="async"
                      onError={(e) => {
                        if (!e.currentTarget.dataset.fallbackApplied) {
                          e.currentTarget.dataset.fallbackApplied = "1";
                          e.currentTarget.src = "/images/trips/bromo-sunrise.jpg";
                        }
                      }}
                      className="w-full h-full object-cover"
                    />
                  </div>
                );
              })}

              <div className="absolute inset-0 z-20 bg-gradient-to-t from-surface via-primary/30 to-black/60 pointer-events-none" />

              <div className="relative z-30 max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-12 flex flex-col sm:flex-row sm:items-start justify-between pt-20 sm:pt-24 gap-4">
                <div className="max-w-xl text-white space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/45 text-[11px] font-bold tracking-wider uppercase">
                    <MaterialIcon name="verified" className="text-xs text-amber-400" />
                    {HERO_SLIDES[currentSlide]?.badge}
                  </span>
                  <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight drop-shadow-sm">
                    {HERO_SLIDES[currentSlide]?.title}
                  </h1>
                  <p className="text-xs sm:text-sm text-white/90 font-medium flex items-center gap-1">
                    <MaterialIcon name="location_on" className="text-sm text-amber-300" />
                    <span>{HERO_SLIDES[currentSlide]?.location}</span>
                  </p>
                </div>

                <div className="self-end sm:self-auto flex items-center gap-2 bg-black/60 backdrop-blur-md text-white px-3 py-1.5 rounded-lg font-caption text-caption">
                  <div className="flex items-center gap-1.5 mr-2">
                    {HERO_SLIDES.map((slide, idx) => (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => setCurrentSlide(idx)}
                        aria-label={`Slide ${idx + 1}`}
                        className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                          currentSlide === idx
                            ? "w-6 bg-secondary-container"
                            : "w-2 bg-white/40 hover:bg-white/70"
                        }`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    aria-label="Slide sebelumnya"
                    onClick={() =>
                      setCurrentSlide((prev) =>
                        prev === 0 ? HERO_SLIDES.length - 1 : prev - 1
                      )
                    }
                    className="w-6 h-6 rounded-full hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <MaterialIcon name="chevron_left" className="text-base" />
                  </button>
                  <button
                    type="button"
                    aria-label="Slide berikutnya"
                    onClick={() =>
                      setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length)
                    }
                    className="w-6 h-6 rounded-full hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <MaterialIcon name="chevron_right" className="text-base" />
                  </button>
                </div>
              </div>
            </div>

            {/* SEARCH CAPSULE CARD ALA TRAVELOKA XPERIENCE */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 -mt-16 sm:-mt-24 relative z-30">
              <div className="bg-white rounded-3xl p-4 sm:p-6 shadow-[0_10px_30px_rgba(15,23,42,0.07)] border border-slate-200/70 mb-6">
                {/* 1. Kategori Trip Tabs */}
                <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-4 border-b border-slate-100">
                  {[
                    { id: "", label: "Semua Kategori", icon: "travel_explore" },
                    { id: "open_trip", label: "Open Trip Gabungan", icon: "groups" },
                    { id: "private_trip", label: "Private Trip Eksklusif", icon: "directions_car" },
                    { id: "multi_day", label: "Paket Multi-Hari (2H+)", icon: "date_range" },
                  ].map((tab) => {
                    const isActive = selectedTripType === tab.id;
                    return (
                      <button
                        key={tab.id}
                        onClick={() => setSelectedTripType(tab.id)}
                        className={`px-3.5 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          isActive
                            ? "bg-primary text-white shadow-xs"
                            : "bg-slate-100/80 hover:bg-slate-200 text-slate-700 border border-slate-200/50"
                        }`}
                        type="button"
                      >
                        <MaterialIcon name={tab.icon} className="text-base" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* 2. Unified Search Capsule Bar */}
                <div className="rounded-2xl lg:rounded-full bg-slate-50/90 border border-slate-200 p-1.5 sm:p-2 shadow-inner">
                  <div className="flex flex-col lg:flex-row items-stretch lg:items-center divide-y lg:divide-y-0 lg:divide-x divide-slate-200 gap-y-2 lg:gap-y-0">
                    {/* Segment 1: Destinasi */}
                    <div className="flex-[1.3] px-4 py-2 hover:bg-white rounded-xl lg:rounded-l-full transition-all group">
                      <label
                        htmlFor="explore-search-input"
                        className="text-[10px] uppercase font-extrabold tracking-wider text-slate-500 group-hover:text-primary transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <MaterialIcon name="pin_drop" className="text-xs text-primary" />
                        Destinasi Tujuan
                      </label>
                      <div className="relative mt-0.5">
                        <input
                          id="explore-search-input"
                          className="w-full bg-transparent text-sm font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none"
                          placeholder="Cari Bromo, Labuan Bajo, Nusa Penida..."
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleSearchSubmit();
                            }
                          }}
                        />
                      </div>
                    </div>

                    {/* Segment 2: Meeting Point */}
                    <div className="flex-1 px-4 py-2 hover:bg-white rounded-xl transition-all cursor-pointer group">
                      <label
                        htmlFor="explore-city-select"
                        className="text-[10px] uppercase font-extrabold tracking-wider text-slate-500 group-hover:text-primary transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <MaterialIcon name="directions_boat" className="text-xs text-primary" />
                        Titik Kumpul
                      </label>
                      <div className="relative mt-0.5 flex items-center justify-between">
                        <select
                          id="explore-city-select"
                          value={selectedCity}
                          onChange={(e) => setSelectedCity(e.target.value)}
                          className="w-full bg-transparent text-sm font-bold text-slate-900 focus:outline-none appearance-none cursor-pointer pr-6"
                        >
                          <option value="all">Semua Kota Asal</option>
                          <option value="mlg-sby">Malang / Surabaya</option>
                          <option value="bwx">Banyuwangi</option>
                          <option value="smg-jpr">Semarang / Jepara</option>
                          <option value="lbj">Labuan Bajo</option>
                          <option value="yog-wsb">Yogyakarta / Wonosobo</option>
                          <option value="dps">Bali / Nusa Penida</option>
                        </select>
                        <MaterialIcon
                          name="expand_more"
                          className="text-base text-slate-400 pointer-events-none absolute right-0"
                        />
                      </div>
                    </div>

                    {/* Segment 3: Tanggal Keberangkatan */}
                    <div
                      className="flex-1 px-4 py-2 hover:bg-white rounded-xl transition-all cursor-pointer group relative"
                      ref={calRef}
                    >
                      <span className="text-[10px] uppercase font-extrabold tracking-wider text-slate-500 group-hover:text-primary transition-colors flex items-center gap-1">
                        <MaterialIcon name="calendar_today" className="text-xs text-primary" />
                        Jadwal Trip
                      </span>
                      <button
                        type="button"
                        onClick={() => setCalOpen((v) => !v)}
                        className="w-full text-left text-sm font-bold text-slate-900 mt-0.5 flex items-center justify-between cursor-pointer"
                      >
                        <span className="truncate">{departureDateLabel}</span>
                        <MaterialIcon
                          name={calOpen ? "keyboard_arrow_up" : "keyboard_arrow_down"}
                          className="text-base text-slate-400 shrink-0 ml-1"
                        />
                      </button>

                      {calOpen && (
                        <div className="absolute top-full left-0 z-50 mt-3 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200 p-4 select-none">
                          <div className="flex items-center justify-between mb-3">
                            <button
                              type="button"
                              aria-label="Bulan sebelumnya"
                              onClick={() => {
                                if (calMonth === 0) {
                                  setCalMonth(11);
                                  setCalYear((y) => y - 1);
                                } else setCalMonth((m) => m - 1);
                              }}
                              className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 transition-colors cursor-pointer"
                            >
                              <MaterialIcon name="chevron_left" className="text-base" />
                            </button>
                            <span className="text-xs font-bold text-slate-900">
                              {MONTH_NAMES[calMonth]} {calYear}
                            </span>
                            <button
                              type="button"
                              aria-label="Bulan berikutnya"
                              onClick={() => {
                                if (calMonth === 11) {
                                  setCalMonth(0);
                                  setCalYear((y) => y + 1);
                                } else setCalMonth((m) => m + 1);
                              }}
                              className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 transition-colors cursor-pointer"
                            >
                              <MaterialIcon name="chevron_right" className="text-base" />
                            </button>
                          </div>

                          <div className="grid grid-cols-7 mb-1 text-center text-[10px] font-bold text-slate-400">
                            {DAY_LABELS.map((d) => (
                              <div key={d} className="py-1">
                                {d}
                              </div>
                            ))}
                          </div>

                          <div className="grid grid-cols-7 gap-y-0.5">
                            {calDays.map((d, i) => {
                              if (!d) return <div key={`e-${i}`} />;
                              const isToday = isSameDay(d, today);
                              const isStart = dateStart && isSameDay(d, dateStart);
                              const isEnd = dateEnd && isSameDay(d, dateEnd);
                              const inRange = isInRange(d, dateStart, dateEnd);
                              const inPreview =
                                !dateEnd &&
                                dateStart &&
                                hoverDate &&
                                isInRange(d, dateStart, hoverDate);
                              const isPast =
                                d <
                                new Date(
                                  today.getFullYear(),
                                  today.getMonth(),
                                  today.getDate()
                                );
                              return (
                                <button
                                  key={formatLocalDateKey(d)}
                                  type="button"
                                  disabled={isPast}
                                  onClick={() => handleCalDayClick(d)}
                                  onMouseEnter={() => setHoverDate(d)}
                                  onMouseLeave={() => setHoverDate(null)}
                                  className={[
                                    "h-7 w-full text-[11px] font-semibold transition-all rounded-lg",
                                    isPast
                                      ? "text-slate-300 opacity-40 cursor-not-allowed"
                                      : "cursor-pointer",
                                    isStart || isEnd
                                      ? "bg-primary text-white font-bold shadow-xs"
                                      : inRange || inPreview
                                        ? "bg-primary/10 text-primary rounded-none"
                                        : isToday
                                          ? "border border-primary text-primary"
                                          : "hover:bg-slate-100 text-slate-800",
                                    isStart && (inRange || inPreview)
                                      ? "rounded-l-lg rounded-r-none"
                                      : "",
                                    isEnd && inRange
                                      ? "rounded-r-lg rounded-l-none"
                                      : "",
                                  ].join(" ")}
                                >
                                  {d.getDate()}
                                </button>
                              );
                            })}
                          </div>

                          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
                            <span className="text-slate-500 font-medium truncate pr-2">
                              {dateStart && !dateEnd
                                ? "Pilih tgl akhir (opsional)"
                                : departureDateLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setDateStart(null);
                                setDateEnd(null);
                              }}
                              className="font-bold text-orange-600 hover:underline shrink-0 cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Segment 4: Peserta (Pax) */}
                    <div className="flex-1 px-4 py-2 hover:bg-white rounded-xl transition-all group">
                      <span className="text-[10px] uppercase font-extrabold tracking-wider text-slate-500 group-hover:text-primary transition-colors flex items-center gap-1">
                        <MaterialIcon name="groups" className="text-xs text-primary" />
                        Jumlah Peserta
                      </span>
                      <div className="flex items-center gap-2 mt-0.5">
                        <button
                          type="button"
                          className="w-7 h-7 rounded-full bg-slate-200/80 hover:bg-slate-300 flex items-center justify-center font-bold text-slate-700 disabled:opacity-30 cursor-pointer text-xs"
                          onClick={() => setPaxCount((prev) => Math.max(1, prev - 1))}
                          disabled={paxCount <= 1}
                          aria-label="Kurangi jumlah peserta"
                        >
                          -
                        </button>
                        <span className="text-sm font-bold text-slate-900 min-w-[52px] text-center">
                          {paxCount} Pax
                        </span>
                        <button
                          type="button"
                          className="w-7 h-7 rounded-full bg-slate-200/80 hover:bg-slate-300 flex items-center justify-center font-bold text-slate-700 cursor-pointer text-xs"
                          onClick={() => setPaxCount((prev) => Math.min(20, prev + 1))}
                          aria-label="Tambah jumlah peserta"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Segment 5: Tombol Cari Kuota */}
                    <div className="px-2 py-1.5 shrink-0 flex items-center justify-center">
                      <button
                        type="button"
                        onClick={handleSearchSubmit}
                        className="w-full lg:w-auto h-11 px-6 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white rounded-xl lg:rounded-full flex items-center justify-center gap-2 font-bold text-sm shadow-sm hover:shadow-md active:scale-95 transition-all cursor-pointer"
                      >
                        <MaterialIcon name="search" className="text-lg" />
                        <span>Cari Kuota</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* 3. Destinasi Populer Cepat */}
                <div className="mt-3.5 pt-2 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-bold text-slate-500 text-[11px] uppercase tracking-wider mr-1">
                    <MaterialIcon
                      name="local_fire_department"
                      className="text-sm text-orange-500"
                    />
                    Populer:
                  </span>
                  {[
                    { label: "Labuan Bajo Padar", query: "Labuan Bajo" },
                    { label: "Bromo Sunrise", query: "Bromo" },
                    { label: "Nusa Penida Bali", query: "Nusa Penida" },
                    { label: "Kawah Ijen Blue Fire", query: "Ijen" },
                    { label: "Karimunjawa Bahari", query: "Karimunjawa" },
                  ].map((trend) => {
                    const isTrendActive =
                      searchQuery.toLowerCase() === trend.query.toLowerCase();
                    return (
                      <button
                        key={trend.label}
                        onClick={() =>
                          setSearchQuery(isTrendActive ? "" : trend.query)
                        }
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                          isTrendActive
                            ? "bg-primary text-white"
                            : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                        }`}
                        type="button"
                      >
                        {trend.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* 2-COLUMN MAIN CONTENT: FILTER SIDEBAR + TOUR PACKAGES GRID */}
          <section
            id="katalog-paket"
            ref={resultsRef}
            className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 py-6 sm:py-8 w-full scroll-mt-20"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* STICKY FILTER SIDEBAR (LEFT) */}
              <aside className="lg:col-span-3 lg:sticky lg:top-20 space-y-6">
                <div className="bg-surface-container-lowest rounded-xl p-5 shadow-sm space-y-6 border border-outline-variant/15">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <MaterialIcon name="tune" className="text-primary text-[20px]" />
                      <span className="font-title-md text-title-md text-on-surface font-bold">
                        Filter Pencarian
                      </span>
                    </div>
                    <button
                      onClick={resetAllFilters}
                      className="text-caption font-body-semibold text-secondary hover:underline font-bold cursor-pointer"
                      type="button"
                    >
                      Reset Semua
                    </button>
                  </div>

                  {/* Quick Status Toggles */}
                  <div className="space-y-2.5">
                    <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                      Status Ketersediaan
                    </span>
                    <div className="space-y-2 text-body-regular text-on-surface-variant">
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          checked={verifiedOnly}
                          onChange={(e) => setVerifiedOnly(e.target.checked)}
                          className="w-4 h-4 rounded text-primary"
                          type="checkbox"
                        />
                        <span>Operator Terverifikasi</span>
                      </label>
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          checked={availableOnly}
                          onChange={(e) => setAvailableOnly(e.target.checked)}
                          className="w-4 h-4 rounded text-primary"
                          type="checkbox"
                        />
                        <span>Masih Tersedia Kursi</span>
                      </label>
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          checked={urgentOnly}
                          onChange={(e) => setUrgentOnly(e.target.checked)}
                          className="w-4 h-4 rounded text-primary"
                          type="checkbox"
                        />
                        <span>Sisa Sedikit (&le; 3 Kursi)</span>
                      </label>
                    </div>
                  </div>

                  {/* Budget Range Slider */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-caption font-body-semibold">
                      <span className="text-on-surface">Batas Harga / Pax</span>
                      <span className="text-primary font-body-semibold font-bold">
                        {maxPrice >= 5000000 ? "Semua Harga" : formatRupiah(maxPrice)}
                      </span>
                    </div>
                    <input
                      className="w-full h-1.5 bg-surface-container-high rounded-lg appearance-none cursor-pointer accent-primary"
                      max="5000000"
                      min="200000"
                      step="100000"
                      type="range"
                      aria-label="Filter batas harga maksimal per peserta"
                      value={maxPrice}
                      onChange={(e) => setMaxPrice(Number(e.target.value))}
                    />
                    <div className="flex justify-between text-caption font-caption text-outline">
                      <span>Rp 200rb</span>
                      <span>Rp 5.0jt+</span>
                    </div>
                  </div>

                  {/* Durasi Wisata Pills */}
                  <div className="space-y-2.5">
                    <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                      Durasi Perjalanan
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: "1d", label: "1 Hari / Midnight" },
                        { id: "2d1n", label: "2H 1M" },
                        { id: "3d2n", label: "3H 2M" },
                        { id: "4d3n", label: "4H 3M+" },
                      ].map((dur) => {
                        const isActive = selectedDuration === dur.id;
                        return (
                          <button
                            key={dur.id}
                            onClick={() =>
                              setSelectedDuration(isActive ? "" : dur.id)
                            }
                            className={`px-2.5 py-2 text-caption font-body-semibold rounded-lg text-center font-bold transition-all cursor-pointer ${
                              isActive
                                ? "bg-primary text-on-primary"
                                : "bg-surface-container text-on-surface hover:bg-surface-container-high"
                            }`}
                            type="button"
                          >
                            {dur.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Fasilitas Termasuk */}
                  <div className="space-y-2.5">
                    <span className="font-body-semibold text-body-semibold text-on-surface block font-bold">
                      Fasilitas Termasuk
                    </span>
                    <div className="space-y-2 font-body-regular text-body-regular text-on-surface-variant">
                      {[
                        { label: "Armada Jeep / Boat", keyword: "jeep" },
                        { label: "Tiket Kawasan / TNBTS", keyword: "tiket" },
                        { label: "Makan & Air Mineral", keyword: "makan" },
                        { label: "Dokumentasi", keyword: "dokumentasi" },
                        { label: "Asuransi Wisata", keyword: "asuransi" },
                      ].map((fac) => (
                        <label
                          key={fac.keyword}
                          className="flex items-center gap-2.5 cursor-pointer"
                        >
                          <input
                            checked={selectedFacilities.includes(fac.keyword)}
                            onChange={() => toggleFacilityFilter(fac.keyword)}
                            className="w-4 h-4 rounded text-primary"
                            type="checkbox"
                          />
                          <span>{fac.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </aside>

              {/* RESULTS & TOUR CATALOG (RIGHT) */}
              <div className="lg:col-span-9 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface-container-lowest p-4 rounded-xl shadow-sm border border-outline-variant/15">
                  <div className="flex flex-col gap-0.5">
                    <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                      Menampilkan {filteredPackages.length} Paket Wisata
                    </h2>
                    <span className="text-xs text-on-surface-variant">
                      Kuota terkunci otomatis untuk {paxCount} peserta
                      {dateStart ? ` pada jadwal ${departureDateLabel}` : ""}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label
                      htmlFor="explore-sort-select"
                      className="font-caption text-caption text-outline"
                    >
                      Urutkan:
                    </label>
                    <div className="relative">
                      <select
                        id="explore-sort-select"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                        className="bg-surface-container-low font-body-semibold text-caption text-on-surface rounded-lg px-3 py-2 pr-8 appearance-none focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer font-bold"
                      >
                        <option value="schedule">Jadwal Terdekat</option>
                        <option value="price_asc">Harga Terendah</option>
                        <option value="rating">Rating Tertinggi</option>
                        <option value="quota">Sisa Kuota Terbanyak</option>
                      </select>
                      <MaterialIcon
                        name="expand_more"
                        className="absolute right-2 top-2 text-outline text-[16px] pointer-events-none"
                      />
                    </div>
                  </div>
                </div>

                {/* TOUR CARDS GRID */}
                {isLoadingPackages ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {[1, 2, 3, 4].map((item) => (
                      <div
                        key={item}
                        className="bg-surface-container-lowest rounded-xl p-4 shadow-sm animate-pulse space-y-4"
                      >
                        <div className="h-44 rounded-lg bg-slate-200" />
                        <div className="h-4 w-1/3 bg-slate-200 rounded" />
                        <div className="h-5 w-3/4 bg-slate-200 rounded" />
                        <div className="h-10 w-full bg-slate-100 rounded-lg" />
                      </div>
                    ))}
                  </div>
                ) : catalogError ? (
                  <div className="bg-rose-50 border border-rose-200 rounded-xl p-8 text-center space-y-3">
                    <MaterialIcon
                      name="error_outline"
                      className="text-[40px] text-rose-600 mx-auto"
                    />
                    <h3 className="font-headline-sm text-headline-sm text-rose-900 font-bold">
                      Gagal Memuat Paket dari Database
                    </h3>
                    <p className="text-xs text-rose-700 max-w-md mx-auto">
                      {catalogError}
                    </p>
                  </div>
                ) : filteredPackages.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {filteredPackages
                      .slice(
                        (currentPage - 1) * ITEMS_PER_PAGE,
                        currentPage * ITEMS_PER_PAGE
                      )
                      .map((pkg) => {
                        const detailHref = `/${pkg.agentSlug}/packages/${pkg.slug}?pax=${paxCount}`;
                        const isCardNavigating = navigatingSlug === pkg.slug;
                        return (
                          <div
                            key={pkg.id}
                            className="bg-surface-container-lowest rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col justify-between group border border-outline-variant/15"
                          >
                            <div>
                              <Link
                                href={detailHref}
                                prefetch={false}
                                onClick={() => setNavigatingSlug(pkg.slug)}
                                className="block relative h-48 w-full overflow-hidden"
                              >
                                <img
                                  alt={pkg.thumbnailAlt}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                  src={pkg.thumbnailUrl}
                                  onError={(e) => {
                                    if (!e.currentTarget.dataset.fallbackApplied) {
                                      e.currentTarget.dataset.fallbackApplied = "1";
                                      e.currentTarget.src =
                                        "/images/trips/merapi-jeep-lava.jpg";
                                    }
                                  }}
                                  loading="lazy"
                                  decoding="async"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20" />
                                <div className="absolute top-3 right-3">
                                  <span className="px-2.5 py-1 rounded-full bg-black/50 text-surface-container-lowest font-caption text-caption font-semibold">
                                    {pkg.categoryLabel}
                                  </span>
                                </div>
                                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-surface-container-lowest gap-2">
                                  <div className="flex items-center gap-1 font-caption text-caption truncate">
                                    <MaterialIcon
                                      name="location_on"
                                      className="text-[16px] shrink-0"
                                    />
                                    <span className="truncate">{pkg.locationDetails}</span>
                                  </div>
                                  {pkg.reviewCount > 0 && (
                                    <div className="flex items-center gap-1 bg-black/50 px-2 py-0.5 rounded font-caption text-caption shrink-0">
                                      <MaterialIcon
                                        name="star"
                                        className="text-secondary-container text-[14px]"
                                      />
                                      <span className="font-body-semibold font-bold">
                                        {pkg.rating}
                                      </span>
                                      <span className="text-outline-variant">
                                        ({pkg.reviewCount})
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </Link>

                              <div className="p-4 space-y-3">
                                <Link
                                  href={`/${pkg.agentSlug}`}
                                  prefetch={false}
                                  className="inline-flex items-center gap-1 text-caption font-body-semibold text-primary hover:underline font-bold"
                                >
                                  <span>{pkg.agentName}</span>
                                  {pkg.isVerified && (
                                    <MaterialIcon
                                      name="verified"
                                      className="text-[14px] text-emerald-600"
                                    />
                                  )}
                                </Link>
                                <Link
                                  href={detailHref}
                                  prefetch={false}
                                  onClick={() => setNavigatingSlug(pkg.slug)}
                                  className="block"
                                >
                                  <h3 className="font-title-md text-title-md text-on-surface group-hover:text-primary transition-colors leading-snug font-bold">
                                    {pkg.title}
                                  </h3>
                                </Link>

                                {/* Quota Progress Widget */}
                                {pkg.quotaStatus === "urgent" ? (
                                  <div className="p-2.5 rounded-lg bg-error-container/40 space-y-1.5">
                                    <div className="flex items-center justify-between text-caption">
                                      <span className="font-body-semibold text-error flex items-center gap-1 font-bold">
                                        <MaterialIcon
                                          name="local_fire_department"
                                          className="text-[15px]"
                                        />
                                        {pkg.quotaLabel}
                                      </span>
                                      <span className="font-caption text-caption text-on-error-container">
                                        {pkg.quotaBadge}
                                      </span>
                                    </div>
                                    <div className="w-full bg-surface-container h-1.5 rounded-full overflow-hidden">
                                      <div
                                        className="bg-error h-full rounded-full transition-all duration-500"
                                        style={{ width: `${pkg.occupancyPercent}%` }}
                                      />
                                    </div>
                                  </div>
                                ) : pkg.quotaStatus === "warning" ? (
                                  <div className="p-2.5 rounded-lg bg-[#fffbeb] space-y-1.5">
                                    <div className="flex items-center justify-between text-caption">
                                      <span className="font-body-semibold text-[#d97706] flex items-center gap-1.5 font-bold">
                                        <span className="w-2 h-2 rounded-full bg-[#f59e0b]" />
                                        {pkg.quotaLabel}
                                      </span>
                                      <span className="font-caption text-caption text-[#d97706]">
                                        {pkg.quotaBadge}
                                      </span>
                                    </div>
                                    <div className="w-full bg-[#fef3c7] h-1.5 rounded-full overflow-hidden">
                                      <div
                                        className="bg-[#f59e0b] h-full rounded-full transition-all duration-500"
                                        style={{ width: `${pkg.occupancyPercent}%` }}
                                      />
                                    </div>
                                  </div>
                                ) : (
                                  <div className="p-2.5 rounded-lg bg-[#ecfdf5] space-y-1.5">
                                    <div className="flex items-center justify-between text-caption">
                                      <span className="font-body-semibold text-[#059669] flex items-center gap-1.5 font-bold">
                                        <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                                        {pkg.quotaLabel}
                                      </span>
                                      <span className="font-caption text-caption text-[#059669]">
                                        {pkg.quotaBadge}
                                      </span>
                                    </div>
                                    <div className="w-full bg-[#d1fae5] h-1.5 rounded-full overflow-hidden">
                                      <div
                                        className="bg-[#10b981] h-full rounded-full transition-all duration-500"
                                        style={{ width: `${pkg.occupancyPercent}%` }}
                                      />
                                    </div>
                                  </div>
                                )}

                                {/* Excursion Meta List */}
                                <div className="grid grid-cols-2 gap-2 text-caption text-on-surface-variant pt-1">
                                  <div className="flex items-center gap-1.5">
                                    <MaterialIcon
                                      name="schedule"
                                      className="text-[16px] text-primary"
                                    />
                                    <span>{pkg.durationLabel}</span>
                                  </div>
                                  <div className="flex items-center gap-1.5 truncate">
                                    <MaterialIcon
                                      name="directions_car"
                                      className="text-[16px] text-primary shrink-0"
                                    />
                                    <span className="truncate">{pkg.vehicleType}</span>
                                  </div>
                                  <div className="flex items-center gap-1.5 truncate">
                                    <MaterialIcon
                                      name="confirmation_number"
                                      className="text-[16px] text-primary shrink-0"
                                    />
                                    <span className="truncate">{pkg.facility}</span>
                                  </div>
                                  <div className="flex items-center gap-1.5 truncate">
                                    <MaterialIcon
                                      name="event_available"
                                      className="text-[16px] text-primary shrink-0"
                                    />
                                    <span className="truncate">
                                      {pkg.nextDepartureDate}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Card Bottom Price & CTA */}
                            <div className="p-4 pt-3 bg-surface-container-low flex items-center justify-between mt-2">
                              <div>
                                {pkg.originalPrice ? (
                                  <span className="font-caption text-caption text-outline line-through block">
                                    {formatRupiah(pkg.originalPrice)}
                                  </span>
                                ) : (
                                  <span className="font-caption text-caption text-outline block">
                                    {pkg.priceNote || "Harga Transparan"}
                                  </span>
                                )}
                                <div className="flex items-baseline gap-1">
                                  <span className="font-headline-sm text-headline-sm text-secondary font-bold">
                                    {formatRupiah(pkg.pricePerPax)}
                                  </span>
                                  <span className="font-caption text-caption text-on-surface-variant">
                                    /pax
                                  </span>
                                </div>
                              </div>
                              <Link
                                href={detailHref}
                                prefetch={false}
                                onClick={() => setNavigatingSlug(pkg.slug)}
                                className="px-4 py-2.5 bg-secondary-container hover:bg-[#e07106] text-surface-container-lowest font-body-semibold text-body-semibold rounded-lg shadow-sm transition-all flex items-center gap-1.5 font-bold"
                              >
                                {isCardNavigating ? (
                                  <>
                                    <MaterialIcon
                                      name="hourglass_top"
                                      className="text-[16px] animate-spin"
                                    />
                                    <span>Memuat...</span>
                                  </>
                                ) : (
                                  <>
                                    <span>Pesan Sekarang</span>
                                    <MaterialIcon
                                      name="arrow_forward"
                                      className="text-[16px]"
                                    />
                                  </>
                                )}
                              </Link>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                ) : (
                  <div className="bg-surface-container-lowest rounded-xl p-12 text-center space-y-4 shadow-sm border border-outline-variant/15">
                    <MaterialIcon
                      name="search_off"
                      className="text-[48px] text-outline mx-auto"
                    />
                    <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                      Paket Wisata Tidak Ditemukan
                    </h3>
                    <p className="font-caption text-caption text-on-surface-variant max-w-md mx-auto">
                      Coba ubah kata kunci pencarian, sesuaikan rentang tanggal dan anggaran, atau pilih kota titik kumpul lainnya.
                    </p>
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary text-xs font-bold shadow-sm hover:bg-primary-container transition cursor-pointer"
                    >
                      Reset Semua Filter
                    </button>
                  </div>
                )}

                {/* PAGINATION BAR */}
                {filteredPackages.length > 0 &&
                  (() => {
                    const totalPages = Math.max(
                      1,
                      Math.ceil(filteredPackages.length / ITEMS_PER_PAGE)
                    );
                    const safePage = Math.min(currentPage, totalPages);
                    const startIdx = (safePage - 1) * ITEMS_PER_PAGE + 1;
                    const endIdx = Math.min(
                      safePage * ITEMS_PER_PAGE,
                      filteredPackages.length
                    );
                    return (
                      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4">
                        <span className="font-caption text-caption text-outline">
                          Menampilkan{" "}
                          <strong className="text-on-surface">
                            {startIdx} - {endIdx}
                          </strong>{" "}
                          dari{" "}
                          <strong className="text-on-surface">
                            {filteredPackages.length}
                          </strong>{" "}
                          paket wisata aktif
                        </span>
                        {totalPages > 1 && (
                          <div className="flex items-center gap-1.5">
                            <button
                              className="w-9 h-9 rounded-lg bg-surface-container-lowest text-on-surface flex items-center justify-center hover:bg-surface-container disabled:opacity-40 transition-colors cursor-pointer"
                              disabled={safePage <= 1}
                              onClick={() =>
                                setCurrentPage((p) => Math.max(1, p - 1))
                              }
                              type="button"
                              aria-label="Halaman sebelumnya"
                            >
                              <MaterialIcon
                                name="chevron_left"
                                className="text-[18px]"
                              />
                            </button>
                            {Array.from(
                              { length: totalPages },
                              (_, i) => i + 1
                            ).map((pageNum) => (
                              <button
                                key={pageNum}
                                onClick={() => setCurrentPage(pageNum)}
                                className={`w-9 h-9 rounded-lg font-body-semibold text-body-semibold flex items-center justify-center transition-colors font-bold cursor-pointer ${
                                  pageNum === safePage
                                    ? "bg-primary text-on-primary shadow-sm"
                                    : "bg-surface-container-lowest text-on-surface hover:bg-surface-container"
                                }`}
                                type="button"
                              >
                                {pageNum}
                              </button>
                            ))}
                            <button
                              className="w-9 h-9 rounded-lg bg-surface-container-lowest text-on-surface flex items-center justify-center hover:bg-surface-container disabled:opacity-40 transition-colors cursor-pointer"
                              disabled={safePage >= totalPages}
                              onClick={() =>
                                setCurrentPage((p) =>
                                  Math.min(totalPages, p + 1)
                                )
                              }
                              type="button"
                              aria-label="Halaman berikutnya"
                            >
                              <MaterialIcon
                                name="chevron_right"
                                className="text-[18px]"
                              />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* FOOTER */}
      <footer className="w-full bg-surface-container-low py-space-xl border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-6 lg:px-12 flex flex-col md:flex-row items-center justify-between gap-space-md text-on-surface-variant">
          <div className="flex items-center gap-space-sm">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-white shadow-sm">
              <MaterialIcon name="explore" className="text-[16px]" />
            </div>
            <span className="font-body-semibold text-body-semibold text-primary font-bold">
              Nusabook UMKM Pariwisata
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-space-lg font-caption text-caption">
            <Link
              className="hover:text-on-surface transition-colors"
              href="/syarat-ketentuan"
            >
              Syarat &amp; Ketentuan
            </Link>
            <Link
              className="hover:text-on-surface transition-colors"
              href="/kebijakan-privasi"
            >
              Kebijakan Privasi
            </Link>
            <Link
              className="hover:text-on-surface transition-colors"
              href="/kebijakan-refund"
            >
              Kebijakan Refund
            </Link>
            <a
              className="hover:text-on-surface transition-colors"
              href={buildCsWhatsappUrl(
                "Halo CS Nusabook, saya ingin bertanya tentang paket wisata."
              )}
              target="_blank"
              rel="noopener noreferrer"
            >
              Kontak CS
            </a>
          </div>
          <div className="font-caption text-caption text-outline">
            © 2026 Nusabook Indonesia. Hak Cipta Dilindungi.
          </div>
        </div>
      </footer>

      {/* Modal Cek Pesanan & E-Tiket Terverifikasi */}
      <BookingRetrieveModal
        open={isTrackModalOpen}
        onClose={() => setIsTrackModalOpen(false)}
      />
    </div>
  );
}
