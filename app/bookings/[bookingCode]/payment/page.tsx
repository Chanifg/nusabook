"use client";

import { useState, useEffect, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MaterialIcon } from "@/components/ui/icon";
import { createClient } from "@/lib/supabase/client";
import { buildCsWhatsappUrl } from "@/lib/config/site";

function formatRupiah(amount: number): string {
  return "Rp " + amount.toLocaleString("id-ID");
}


interface PaymentOption {
  id: string;
  name: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  badge: string;
  type: "VA" | "QRIS";
  instructions: {
    tabs: Array<{ id: string; label: string; icon: string }>;
    steps: Record<string, Array<{ step: number; title: string; desc: string }>>;
  };
}

const PAYMENT_OPTIONS: PaymentOption[] = [
  {
    id: "BCAVA",
    name: "BCA Virtual Account",
    bankCode: "BCA",
    accountNumber: "",
    accountName: "Nusabook Escrow (BCA VA)",
    badge: "Verifikasi Otomatis",
    type: "VA",
    instructions: {
      tabs: [
        { id: "tab1", label: "m-BCA (BCA mobile)", icon: "smartphone" },
        { id: "tab2", label: "myBCA", icon: "apps" },
        { id: "tab3", label: "KlikBCA", icon: "laptop_mac" },
        { id: "tab4", label: "ATM BCA", icon: "local_atm" },
      ],
      steps: {
        tab1: [
          { step: 1, title: "Buka aplikasi BCA mobile", desc: "Login ke m-BCA dengan memasukkan 6 karakter kode akses." },
          { step: 2, title: "Pilih m-Transfer > BCA Virtual Account", desc: "Pilih menu m-Transfer lalu ketuk opsi BCA Virtual Account." },
          { step: 3, title: "Masukkan Nomor Virtual Account", desc: "Ketik atau tempel nomor Virtual Account pada tagihan di atas lalu tekan Send." },
          { step: 4, title: "Konfirmasi & Masukkan PIN", desc: "Periksa nama penerima Nusabook dan nominal, lalu masukkan 6 digit PIN m-BCA." },
        ],
        tab2: [
          { step: 1, title: "Buka aplikasi myBCA", desc: "Login dengan BCA ID Anda." },
          { step: 2, title: "Pilih Transfer > Virtual Account", desc: "Pilih menu Transfer lalu pilih opsi Virtual Account." },
          { step: 3, title: "Masukkan Nomor Virtual Account", desc: "Pilih rekening sumber dana lalu masukkan nomor VA yang tertera." },
          { step: 4, title: "Selesaikan Pembayaran", desc: "Konfirmasi tagihan dan otorisasi dengan PIN myBCA." },
        ],
        tab3: [
          { step: 1, title: "Login ke KlikBCA Individual", desc: "Masukkan User ID dan PIN KlikBCA Anda." },
          { step: 2, title: "Pilih Transfer Dana > Transfer ke BCA Virtual Account", desc: "Buka menu transfer dana VA." },
          { step: 3, title: "Masukkan Nomor Virtual Account", desc: "Pastikan nominal tagihan sesuai lalu kirim respon KeyBCA." },
        ],
        tab4: [
          { step: 1, title: "Masukkan Kartu & PIN ATM BCA", desc: "Masukkan kartu debit di ATM BCA lalu ketik PIN 6 digit Anda." },
          { step: 2, title: "Pilih Transaksi Lainnya > Transfer", desc: "Pilih Ke Rekening BCA Virtual Account." },
          { step: 3, title: "Masukkan Nomor VA & Konfirmasi", desc: "Periksa detail tagihan di layar lalu tekan Ya." },
        ],
      },
    },
  },
  {
    id: "MANDIRIVA",
    name: "Mandiri Virtual Account",
    bankCode: "MANDIRI",
    accountNumber: "",
    accountName: "Nusabook Escrow (Mandiri VA)",
    badge: "Verifikasi Otomatis",
    type: "VA",
    instructions: {
      tabs: [
        { id: "tab1", label: "Livin' by Mandiri", icon: "smartphone" },
        { id: "tab2", label: "Mandiri Internet", icon: "laptop_mac" },
        { id: "tab3", label: "ATM Mandiri", icon: "local_atm" },
      ],
      steps: {
        tab1: [
          { step: 1, title: "Buka aplikasi Livin' by Mandiri", desc: "Login menggunakan sidik jari atau password Livin'." },
          { step: 2, title: "Pilih Menu Bayar > Virtual Account", desc: "Pilih penyedia jasa atau masukkan nomor VA tagihan Anda." },
          { step: 3, title: "Periksa Nominal & Konfirmasi", desc: "Pastikan nominal tagihan tertera sesuai pemesanan." },
          { step: 4, title: "Konfirmasi & Masukkan PIN Livin'", desc: "Ketuk Lanjut Bayar dan masukkan PIN 6 digit Livin' Anda." },
        ],
        tab2: [
          { step: 1, title: "Login Mandiri Online", desc: "Buka ib.bankmandiri.co.id dan masukkan kredensial Anda." },
          { step: 2, title: "Pilih Bayar > Multi Payment", desc: "Pilih rekening sumber dan masukkan kode VA tagihan Anda." },
          { step: 3, title: "Otorisasi Transaksi", desc: "Masukkan respon token Mandiri untuk menyelesaikan pembayaran." },
        ],
        tab3: [
          { step: 1, title: "Masukkan Kartu ATM & PIN", desc: "Pilih menu Bayar/Beli lalu pilih Multi Payment." },
          { step: 2, title: "Masukkan Kode Perusahaan & Nomor VA", desc: "Masukkan nomor VA yang tertera di layar lalu tekan Benar." },
          { step: 3, title: "Konfirmasi & Selesai", desc: "Periksa nama Nusabook dan tekan Ya pada layar ATM." },
        ],
      },
    },
  },
  {
    id: "BNIVA",
    name: "BNI Virtual Account",
    bankCode: "BNI",
    accountNumber: "",
    accountName: "Nusabook Escrow (BNI VA)",
    badge: "Verifikasi Otomatis",
    type: "VA",
    instructions: {
      tabs: [
        { id: "tab1", label: "BNI Mobile Banking", icon: "smartphone" },
        { id: "tab2", label: "BNI Internet Banking", icon: "laptop_mac" },
        { id: "tab3", label: "ATM BNI", icon: "local_atm" },
      ],
      steps: {
        tab1: [
          { step: 1, title: "Buka BNI Mobile Banking", desc: "Login dengan MPIN 6 digit atau biometrik Anda." },
          { step: 2, title: "Pilih Menu Pembayaran > Virtual Account Billing", desc: "Pilih opsi Input Baru." },
          { step: 3, title: "Masukkan Nomor VA BNI", desc: "Tagihan akan muncul otomatis sesuai rincian pesanan." },
          { step: 4, title: "Masukkan Password Transaksi", desc: "Konfirmasi pembayaran lalu simpan bukti transfer." },
        ],
        tab2: [
          { step: 1, title: "Login BNI Internet Banking", desc: "Buka ibank.bni.co.id lalu pilih Transaksi Pembayaran." },
          { step: 2, title: "Pilih Virtual Account Billing", desc: "Masukkan nomor VA tagihan lalu selesaikan dengan BNI e-Secure." },
        ],
        tab3: [
          { step: 1, title: "Gunakan ATM BNI", desc: "Pilih Menu Lain > Pembayaran > Virtual Account Billing." },
          { step: 2, title: "Masukkan Nomor VA BNI", desc: "Konfirmasi nama Nusabook dan tagihan lalu tekan Ya." },
        ],
      },
    },
  },
  {
    id: "BRIVA",
    name: "BRI Virtual Account (BRIVA)",
    bankCode: "BRI",
    accountNumber: "",
    accountName: "Nusabook Escrow (BRIVA)",
    badge: "Verifikasi Otomatis",
    type: "VA",
    instructions: {
      tabs: [
        { id: "tab1", label: "BRImo", icon: "smartphone" },
        { id: "tab2", label: "Internet Banking BRI", icon: "laptop_mac" },
        { id: "tab3", label: "ATM BRI", icon: "local_atm" },
      ],
      steps: {
        tab1: [
          { step: 1, title: "Buka aplikasi BRImo", desc: "Login menggunakan username/password atau fingerprint." },
          { step: 2, title: "Pilih Menu Tagihan > BRIVA", desc: "Pilih Pembayaran Baru lalu masukkan nomor BRIVA pada tagihan." },
          { step: 3, title: "Konfirmasi Rincian", desc: "Pastikan nominal tagihan dan nama Nusabook sesuai." },
          { step: 4, title: "Masukkan PIN BRImo", desc: "Ketik 6 digit PIN BRImo untuk konfirmasi pembayaran." },
        ],
        tab2: [
          { step: 1, title: "Login ib.bri.co.id", desc: "Pilih menu Pembayaran > BRIVA lalu masukkan nomor BRIVA Anda." },
          { step: 2, title: "Konfirmasi dengan m-Token", desc: "Masukkan password dan m-Token BRI untuk menyelesaikan." },
        ],
        tab3: [
          { step: 1, title: "Gunakan ATM BRI", desc: "Pilih Transaksi Lain > Pembayaran > Lainnya > BRIVA." },
          { step: 2, title: "Masukkan Nomor BRIVA", desc: "Periksa konfirmasi data di layar lalu tekan Ya." },
        ],
      },
    },
  },
  {
    id: "QRIS",
    name: "QRIS Nusabook (MBL760134*Gerai NA)",
    bankCode: "QRIS",
    accountNumber: "ID1024321643065",
    accountName: "MBL760134*Gerai NA",
    badge: "QRIS Statis + Upload Bukti",
    type: "QRIS",
    instructions: {
      tabs: [
        { id: "tab1", label: "GoPay / OVO / DANA", icon: "qr_code_2" },
        { id: "tab2", label: "ShopeePay / LinkAja", icon: "account_balance_wallet" },
        { id: "tab3", label: "Mobile Banking (BCA, Mandiri, BRI, BNI)", icon: "smartphone" },
      ],
      steps: {
        tab1: [
          { step: 1, title: "Scan atau Simpan Gambar QRIS", desc: "Pindai QRIS MBL760134*Gerai NA (NMID: ID1024321643065) atau pilih Simpan Gambar QRIS lalu unggah dari galeri e-wallet." },
          { step: 2, title: "Masukkan Nominal Persis Sesuai Tagihan", desc: "Klik Salin Nominal dan pastikan nama merchant yang muncul di aplikasi adalah MBL760134*Gerai NA." },
          { step: 3, title: "Upload Screenshot Bukti Transfer", desc: "Unggah bukti transfer di formulir bawah agar Admin memverifikasi dan menerbitkan E-Tiket Anda." },
        ],
        tab2: [
          { step: 1, title: "Buka ShopeePay atau LinkAja", desc: "Pilih menu Bayar / Scan QRIS lalu pindai kode atau unggah dari galeri." },
          { step: 2, title: "Cek Nama Merchant & Nominal Persis", desc: "Pastikan tertera MBL760134*Gerai NA dan nominal persis hingga digit terakhir." },
          { step: 3, title: "Upload Bukti Transfer", desc: "Screenshot struk berhasil lalu kirim melalui form Upload Bukti Pembayaran." },
        ],
        tab3: [
          { step: 1, title: "Buka Aplikasi Mobile Banking", desc: "BCA mobile, myBCA, Livin' by Mandiri, BRImo, BNI Mobile, atau CIMB Octo." },
          { step: 2, title: "Pilih QRIS & Masukkan Nominal Persis", desc: "Pastikan penerima terbaca MBL760134*Gerai NA lalu selesaikan transaksi." },
          { step: 3, title: "Unggah Bukti di Halaman Ini", desc: "Lampirkan screenshot bukti bayar agar status pesanan berubah menjadi Menunggu Verifikasi." },
        ],
      },
    },
  },
];

export default function PaymentInstructionPage({
  params,
}: {
  params: Promise<{ bookingCode: string }>;
}) {
  const { bookingCode } = use(params);
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<string>("tab1");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [checkLabel, setCheckLabel] = useState<string>("Saya Sudah Bayar / Cek Status");
  const [isChangeMethodOpen, setIsChangeMethodOpen] = useState<boolean>(false);
  const [selectedMethodId, setSelectedMethodId] = useState<string>("QRIS");
  const [paymentStatus, setPaymentStatus] = useState<string>("UNPAID");

  // Dynamic booking state
  const [totalAmount, setTotalAmount] = useState<number>(0);
  const [customerName, setCustomerName] = useState<string>("Memuat...");
  const [tripTitle, setTripTitle] = useState<string>("Memuat detail pesanan...");
  const [tripThumbnailUrl, setTripThumbnailUrl] = useState<string>("/images/trips/bromo-sunrise.jpg");
  const [departureDateText, setDepartureDateText] = useState<string>("-");
  const [meetingPoint, setMeetingPoint] = useState<string>("-");
  const [agentBusinessName, setAgentBusinessName] = useState<string>("Mitra Travel Nusabook");
  const [agentBankName, setAgentBankName] = useState<string>("QRIS");
  const [agentBankAccountNumber, setAgentBankAccountNumber] = useState<string>("");
  const [agentBankAccountName, setAgentBankAccountName] = useState<string>("Nusabook Escrow");
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>("/images/qris-gerai-na.jpeg");
  const [isDownloadingQris, setIsDownloadingQris] = useState<boolean>(false);
  const [isCancelling, setIsCancelling] = useState<boolean>(false);
  const [isBookingLoading, setIsBookingLoading] = useState<boolean>(true);
  const [passengersList, setPassengersList] = useState<Array<{ full_name: string; id_card_number?: string | null }>>([]);
  const [paxCount, setPaxCount] = useState<number>(1);
  const [paymentExpiredAt, setPaymentExpiredAt] = useState<string | null>(null);
  const [paymentProofUrl, setPaymentProofUrl] = useState<string | null>(null);
  const [paymentProofUploadedAt, setPaymentProofUploadedAt] = useState<string | null>(null);
  const [paymentRejectionReason, setPaymentRejectionReason] = useState<string | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [isUploadingProof, setIsUploadingProof] = useState<boolean>(false);
  const [proofUploadError, setProofUploadError] = useState<string | null>(null);

  // Real-time countdown & booking access token
  const initialSeconds = 20 * 60;
  const [totalSeconds, setTotalSeconds] = useState<number>(initialSeconds);
  const [bookingToken, setBookingToken] = useState<string>("");

  const getTokenQuery = (tok?: string) => {
    const activeToken =
      tok ||
      bookingToken ||
      (typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("token") || ""
        : "");
    return activeToken ? `?token=${encodeURIComponent(activeToken)}` : "";
  };

  useEffect(() => {
    let isMounted = true;
    const urlToken =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("token") || ""
        : "";
    if (urlToken) setBookingToken(urlToken);

    const buildEticketHref = () =>
      `/bookings/${bookingCode}${urlToken ? `?token=${encodeURIComponent(urlToken)}` : ""}`;

    async function loadBooking() {
      try {
        const supabase = createClient();
        const { data: bData } = await (supabase.from("bookings") as any)
          .select("*, travel_agents(*), trip_schedules(*, tour_packages(*)), booking_passengers(*), payments(*)")
          .eq("booking_code", bookingCode)
          .maybeSingle();

        if (bData && isMounted) {
          if (bData.payment_status === "PAID") {
            router.push(buildEticketHref());
            return;
          }
          if (bData.payment_status) {
            setPaymentStatus(bData.payment_status);
          }

          if (bData.customer_name) setCustomerName(bData.customer_name);
          const payRow = Array.isArray(bData.payments) ? bData.payments[0] : bData.payments;
          if (payRow?.qris_url) setQrCodeUrl(payRow.qris_url);
          if (bData.payment_proof_url) setPaymentProofUrl(bData.payment_proof_url);
          if (bData.payment_proof_uploaded_at) setPaymentProofUploadedAt(bData.payment_proof_uploaded_at);
          if (bData.payment_rejection_reason) setPaymentRejectionReason(bData.payment_rejection_reason);
          if (bData.payment_method) {
            const pm = String(bData.payment_method).toUpperCase();
            if (pm.includes("QRIS")) setSelectedMethodId("QRIS");
            else if (PAYMENT_OPTIONS.some((opt) => opt.id === pm)) setSelectedMethodId(pm);
          }

          if (bData.total_amount) {
            setTotalAmount(Number(bData.total_amount));
          }
          if (bData.total_pax) {
            setPaxCount(Number(bData.total_pax));
          }
          if (bData.payment_expired_at) {
            setPaymentExpiredAt(bData.payment_expired_at);
            const remaining = Math.max(
              0,
              Math.floor((new Date(bData.payment_expired_at).getTime() - Date.now()) / 1000)
            );
            setTotalSeconds(remaining);
            if (remaining === 0 && bData.payment_status === "UNPAID") {
              fetch(`/api/bookings/${bookingCode}`, { cache: "no-store" }).catch(() => null);
              setPaymentStatus("EXPIRED");
            }
          }

          const pkg = (bData as any).trip_schedules?.tour_packages;
          if (pkg?.title) {
            setTripTitle(pkg.title);
          }
          if (pkg?.thumbnail_url && !String(pkg.thumbnail_url).includes("unsplash.com")) {
            setTripThumbnailUrl(pkg.thumbnail_url);
          }
          if (pkg?.meeting_point) {
            setMeetingPoint(pkg.meeting_point);
          }
          const depDate = (bData as any).trip_schedules?.departure_date;
          if (depDate) {
            try {
              setDepartureDateText(
                new Date(depDate).toLocaleDateString("id-ID", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })
              );
            } catch {
              setDepartureDateText(String(depDate));
            }
          }

          const agent = (bData as any).travel_agents;
          if (agent) {
            if (agent.business_name) setAgentBusinessName(agent.business_name);
            if (agent.bank_name) setAgentBankName(agent.bank_name);
            if (agent.bank_account_number) setAgentBankAccountNumber(agent.bank_account_number);
            if (agent.bank_account_name) setAgentBankAccountName(agent.bank_account_name);
          }

          if (bData.booking_passengers && Array.isArray(bData.booking_passengers)) {
            setPassengersList(bData.booking_passengers);
          }
          setIsBookingLoading(false);
          return;
        }
      } catch {
        // Fallback to API
      }

      if (isMounted) {
        const tokenParam = urlToken ? `?token=${encodeURIComponent(urlToken)}` : "";
        try {
          const res = await fetch(`/api/bookings/${bookingCode}${tokenParam}`, {
            cache: "no-store",
          });
          if (res.ok) {
            const json = await res.json();
            const b = json.booking;
            if (b) {
              if (b.payment_status === "PAID") {
                router.push(buildEticketHref());
                return;
              }
              if (b.payment_status) setPaymentStatus(b.payment_status);
              if (b.customer_name) setCustomerName(b.customer_name);
              if (b.payment_method) {
                const pm = String(b.payment_method).toUpperCase();
                if (pm.includes("QRIS")) setSelectedMethodId("QRIS");
                else if (PAYMENT_OPTIONS.some((opt) => opt.id === pm)) setSelectedMethodId(pm);
              }
              if (b.total_amount) setTotalAmount(Number(b.total_amount));
              if (b.total_pax) setPaxCount(Number(b.total_pax));
              if (b.tripTitle) setTripTitle(b.tripTitle);
              if (b.qrCodeUrl) setQrCodeUrl(b.qrCodeUrl);
              if (b.paymentProofUrl || b.payment_proof_url) {
                setPaymentProofUrl(b.paymentProofUrl || b.payment_proof_url);
              }
              if (b.paymentProofUploadedAt || b.payment_proof_uploaded_at) {
                setPaymentProofUploadedAt(b.paymentProofUploadedAt || b.payment_proof_uploaded_at);
              }
              if (b.paymentRejectionReason || b.payment_rejection_reason) {
                setPaymentRejectionReason(b.paymentRejectionReason || b.payment_rejection_reason);
              }
              if (b.virtualAccountNumber) setAgentBankAccountNumber(b.virtualAccountNumber);
              if (b.trip_schedules?.tour_packages?.title) {
                setTripTitle(b.trip_schedules.tour_packages.title);
              }
              if (b.trip_schedules?.tour_packages?.meeting_point) {
                setMeetingPoint(b.trip_schedules.tour_packages.meeting_point);
              }
              if (b.trip_schedules?.departure_date) {
                try {
                  setDepartureDateText(
                    new Date(b.trip_schedules.departure_date).toLocaleDateString("id-ID", {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })
                  );
                } catch {
                  setDepartureDateText(String(b.trip_schedules.departure_date));
                }
              }
              if (b.travel_agents) {
                if (b.travel_agents.business_name) setAgentBusinessName(b.travel_agents.business_name);
                if (b.travel_agents.bank_name) setAgentBankName(b.travel_agents.bank_name);
                if (b.travel_agents.bank_account_number) setAgentBankAccountNumber(b.travel_agents.bank_account_number);
                if (b.travel_agents.bank_account_name) setAgentBankAccountName(b.travel_agents.bank_account_name);
              }
              if (b.payment_expired_at) {
                setPaymentExpiredAt(b.payment_expired_at);
                const remaining = Math.max(
                  0,
                  Math.floor((new Date(b.payment_expired_at).getTime() - Date.now()) / 1000)
                );
                setTotalSeconds(remaining);
              }
              if (b.passengers && Array.isArray(b.passengers)) {
                setPassengersList(b.passengers);
              }
            }
          }
        } catch {
          // Fallback retained
        } finally {
          if (isMounted) setIsBookingLoading(false);
        }
      }
    }

    loadBooking();
    fetch("/api/platform/payment-config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (cfg?.qris?.imageUrl && isMounted && !cfg.qris.imageUrl.includes("qrserver.com")) {
          setQrCodeUrl(cfg.qris.imageUrl);
        }
      })
      .catch(() => null);

    // Auto-polling verifikasi mutasi bank / QRIS setiap 4 detik
    const pollInterval = setInterval(async () => {
      if (!isMounted) return;
      const handleResolvedStatus = (st?: string | null) => {
        if (!st || !isMounted) return;
        if (st === "PAID") {
          clearInterval(pollInterval);
          router.push(buildEticketHref());
          return;
        }
        if (st === "WAITING_VERIFICATION") {
          setPaymentStatus("WAITING_VERIFICATION");
          return;
        }
        if (st === "UNPAID") {
          setPaymentStatus("UNPAID");
        }
        if (st === "EXPIRED" || st === "CANCELLED" || st === "PAID_AFTER_EXPIRED") {
          setPaymentStatus(st);
          setTotalSeconds(0);
          clearInterval(pollInterval);
        }
      };

      try {
        const supabase = createClient();
        const { data: checkData } = await (supabase.from("bookings") as any)
          .select("payment_status, payment_proof_url, payment_proof_uploaded_at, payment_rejection_reason")
          .eq("booking_code", bookingCode)
          .maybeSingle();

        if (checkData?.payment_status) {
          if (checkData.payment_proof_url) setPaymentProofUrl(checkData.payment_proof_url);
          if (checkData.payment_proof_uploaded_at) {
            setPaymentProofUploadedAt(checkData.payment_proof_uploaded_at);
          }
          setPaymentRejectionReason(checkData.payment_rejection_reason || null);
          handleResolvedStatus(checkData.payment_status);
          return;
        }
      } catch {
        // Fallback polling via API lokal
      }

      try {
        const tokenParam = urlToken ? `?token=${encodeURIComponent(urlToken)}` : "";
        const res = await fetch(`/api/bookings/${bookingCode}${tokenParam}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const json = await res.json();
          const bk = json?.booking;
          if (bk) {
            if (bk.paymentProofUrl || bk.payment_proof_url) {
              setPaymentProofUrl(bk.paymentProofUrl || bk.payment_proof_url);
            }
            if (bk.paymentProofUploadedAt || bk.payment_proof_uploaded_at) {
              setPaymentProofUploadedAt(bk.paymentProofUploadedAt || bk.payment_proof_uploaded_at);
            }
            setPaymentRejectionReason(
              bk.paymentRejectionReason || bk.payment_rejection_reason || null
            );
            handleResolvedStatus(bk.payment_status);
          }
        }
      } catch {
        // silent fallback
      }
    }, 4000);

    return () => {
      isMounted = false;
      clearInterval(pollInterval);
    };
  }, [bookingCode, router]);

  useEffect(() => {
    const timer = setInterval(() => {
      setTotalSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (totalSeconds === 0 && paymentStatus === "UNPAID") {
      fetch(`/api/bookings/${bookingCode}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          const st = json?.booking?.payment_status;
          if (st === "EXPIRED" || st === "PAID_AFTER_EXPIRED" || st === "CANCELLED") {
            setPaymentStatus(st);
          } else if (st === "PAID") {
            router.push(`/bookings/${bookingCode}`);
          }
        })
        .catch(() => null);
    }
  }, [totalSeconds, paymentStatus, bookingCode, router]);

  useEffect(() => {
    return () => {
      if (proofPreviewUrl) {
        URL.revokeObjectURL(proofPreviewUrl);
      }
    };
  }, [proofPreviewUrl]);

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  };

  const copyToClipboard = async (text: string, message: string) => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(message);
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      showToast(message);
    } catch {
      showToast("Salin otomatis gagal; silakan salin teks secara manual.");
    }
  };

  const resolveProofDisplayUrl = (rawUrl: string | null): string | null => {
    if (!rawUrl) return null;
    if (rawUrl.startsWith("/api/bookings/") && bookingToken && !rawUrl.includes("token=")) {
      const sep = rawUrl.includes("?") ? "&" : "?";
      return `${rawUrl}${sep}token=${encodeURIComponent(bookingToken)}`;
    }
    return rawUrl;
  };

  const handleDownloadQris = async () => {
    setIsDownloadingQris(true);
    const tokenPart = bookingToken ? `&token=${encodeURIComponent(bookingToken)}` : "";
    const proxyUrl = `/api/qris/image?bookingCode=${encodeURIComponent(bookingCode)}&download=1${tokenPart}`;
    try {
      const response = await fetch(proxyUrl, { cache: "no-store" });
      if (!response.ok) {
        throw new Error("Gagal mengunduh QRIS");
      }
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `QRIS-Gerai-NA-${bookingCode}.jpeg`;
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
      showToast("Gambar QRIS Gerai NA tersimpan! Scan dari Galeri di e-wallet atau m-banking.");
    } catch {
      window.open("/images/qris-gerai-na.jpeg", "_blank", "noopener,noreferrer");
      showToast("Gambar QRIS dibuka di tab baru. Tekan lama gambar untuk simpan ke Galeri.");
    } finally {
      setIsDownloadingQris(false);
    }
  };

  const handleSelectProofFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setProofUploadError(null);
    const file = e.target.files?.[0] || null;
    if (!file) {
      setProofFile(null);
      setProofPreviewUrl(null);
      return;
    }
    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!allowedTypes.has(file.type)) {
      setProofUploadError("Format file tidak didukung. Gunakan gambar JPG, PNG, atau WEBP.");
      setProofFile(null);
      setProofPreviewUrl(null);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProofUploadError("Ukuran file melebihi batas maksimal 5 MB.");
      setProofFile(null);
      setProofPreviewUrl(null);
      return;
    }
    if (proofPreviewUrl) {
      URL.revokeObjectURL(proofPreviewUrl);
    }
    setProofFile(file);
    const preview = URL.createObjectURL(file);
    setProofPreviewUrl(preview);
  };

  const handleUploadProof = async () => {
    if (!proofFile) {
      setProofUploadError("Silakan pilih screenshot bukti pembayaran terlebih dahulu.");
      return;
    }
    setProofUploadError(null);
    setIsUploadingProof(true);
    try {
      const formData = new FormData();
      formData.append("file", proofFile);
      const res = await fetch(`/api/bookings/${encodeURIComponent(bookingCode)}/proof${getTokenQuery()}`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Gagal mengunggah bukti pembayaran.");
      }
      setPaymentProofUrl(json.proofUrl);
      setPaymentProofUploadedAt(json.uploadedAt || new Date().toISOString());
      setPaymentRejectionReason(null);
      setPaymentStatus("WAITING_VERIFICATION");
      setProofFile(null);
      setProofPreviewUrl(null);
      showToast("Bukti transfer berhasil diunggah! Pesanan kini menunggu verifikasi Admin.");
    } catch (err: any) {
      setProofUploadError(err?.message || "Gagal mengunggah bukti pembayaran.");
    } finally {
      setIsUploadingProof(false);
    }
  };

  const formatClock = (seconds: number) => {
    if (seconds <= 0) return "00:00 (Expired)";
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins < 10 ? "0" + mins : mins}:${secs < 10 ? "0" + secs : secs}`;
  };

  const progressPercent = Math.max(0, Math.min(100, (totalSeconds / initialSeconds) * 100));

  const triggerCheckPayment = async () => {
    setIsChecking(true);
    setCheckLabel("Memeriksa Status...");

    try {
      let currentStatus = "";

      try {
        const supabase = createClient();
        const { data: latestBooking } = await (supabase.from("bookings") as any)
          .select("payment_status, payment_proof_url, payment_proof_uploaded_at, payment_rejection_reason")
          .eq("booking_code", bookingCode)
          .maybeSingle();

        if (latestBooking?.payment_status) {
          currentStatus = latestBooking.payment_status;
          if (latestBooking.payment_proof_url) setPaymentProofUrl(latestBooking.payment_proof_url);
          if (latestBooking.payment_proof_uploaded_at) {
            setPaymentProofUploadedAt(latestBooking.payment_proof_uploaded_at);
          }
          setPaymentRejectionReason(latestBooking.payment_rejection_reason || null);
        }
      } catch {
        // Fallback to booking status API
      }

      if (!currentStatus) {
        const res = await fetch(`/api/bookings/${bookingCode}${getTokenQuery()}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = await res.json();
          const bk = data?.booking;
          currentStatus = bk?.payment_status || "";
          if (bk?.paymentProofUrl || bk?.payment_proof_url) {
            setPaymentProofUrl(bk.paymentProofUrl || bk.payment_proof_url);
          }
          setPaymentRejectionReason(
            bk?.paymentRejectionReason || bk?.payment_rejection_reason || null
          );
        }
      }

      if (currentStatus === "PAID") {
        setCheckLabel("Pembayaran Terverifikasi!");
        showToast("Pembayaran berhasil diverifikasi!");
        setTimeout(() => {
          router.push(`/bookings/${bookingCode}${getTokenQuery()}`);
        }, 1000);
        return;
      }

      if (currentStatus === "WAITING_VERIFICATION") {
        setPaymentStatus("WAITING_VERIFICATION");
        setCheckLabel("Menunggu Verifikasi Admin");
        showToast("Bukti pembayaran Anda sedang diverifikasi Admin. E-Tiket terbit segera setelah disetujui.");
        setTimeout(() => setCheckLabel("Cek Status Pembayaran"), 3000);
        return;
      }

      if (currentStatus === "PAID_AFTER_EXPIRED") {
        setPaymentStatus("PAID_AFTER_EXPIRED");
        setTotalSeconds(0);
        setCheckLabel("Pembayaran Terlambat Tercatat");
        showToast("Pembayaran masuk setelah batas waktu habis. Tim Admin sedang meninjau refund/reschedule.");
        return;
      }

      if (currentStatus === "EXPIRED" || currentStatus === "CANCELLED") {
        setPaymentStatus(currentStatus);
        setTotalSeconds(0);
        setCheckLabel("Waktu Pembayaran Habis");
        showToast("Masa berlaku pembayaran telah berakhir. Silakan buat pesanan baru.");
        return;
      }

      setCheckLabel("Belum Ada Mutasi Masuk");
      showToast("Pembayaran belum masuk. Pastikan transfer atau scan QRIS sudah berhasil.");
      setTimeout(() => setCheckLabel("Cek Status Pembayaran"), 3000);
    } catch {
      setCheckLabel("Gagal Memeriksa Status");
      showToast("Gagal memeriksa status pembayaran. Silakan coba lagi.");
      setTimeout(() => setCheckLabel("Cek Status Pembayaran"), 3000);
    } finally {
      setIsChecking(false);
    }
  };

  const currentMethod = PAYMENT_OPTIONS.find((m) => m.id === selectedMethodId) || PAYMENT_OPTIONS[0];

  const handleApplyMethod = async (newMethodId: string) => {
    const targetMethod = PAYMENT_OPTIONS.find((m) => m.id === newMethodId);
    if (!targetMethod) return;

    try {
      const res = await fetch(`/api/bookings/${bookingCode}${getTokenQuery()}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payment_method: targetMethod.id,
          bank_name: targetMethod.bankCode,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(json?.error || "Gagal memperbarui metode pembayaran pada gateway.");
        return;
      }

      setSelectedMethodId(targetMethod.id);
      setActiveTab("tab1");
      setAgentBankName(targetMethod.bankCode);
      setAgentBankAccountNumber(
        json?.invoice?.virtualAccountNumber || json?.invoice?.invoiceId || ""
      );
      setAgentBankAccountName(targetMethod.accountName);
      if (json?.invoice?.qrCodeUrl) {
        setQrCodeUrl(json.invoice.qrCodeUrl);
      }
      setIsChangeMethodOpen(false);
      showToast(`Metode pembayaran berhasil diubah ke ${targetMethod.name}`);
    } catch {
      showToast("Gagal menghubungi server untuk memperbarui metode pembayaran.");
    }
  };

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
            <Link className="font-body-regular text-body-regular text-on-surface-variant hover:text-on-surface transition-colors" href="/pesona-merapi">
              Etalase Paket
            </Link>
            <span className="transition-colors text-primary font-body-semibold font-bold">
              Instruksi Pembayaran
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
            <Link
              href="/account"
              className="flex items-center gap-space-sm pl-space-xs hover:opacity-90 transition-opacity"
            >
              <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-bold text-xs ring-2 ring-surface-container-high">
                {customerName.charAt(0).toUpperCase()}
              </div>
              <div className="hidden md:flex flex-col text-left">
                <span className="font-body-semibold text-body-semibold text-on-surface leading-tight font-bold">
                  {customerName}
                </span>
                <span className="font-caption text-caption text-outline truncate max-w-[140px]">
                  {agentBusinessName}
                </span>
              </div>
            </Link>
          </div>
        </div>
      </header>

      {/* TOAST NOTIFICATION */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-space-sm bg-inverse-surface text-inverse-on-surface px-space-md py-space-sm rounded-lg shadow-xl animate-bounce">
          <MaterialIcon name="check_circle" className="text-[#10b981] text-[20px]" />
          <span className="font-body-semibold text-body-semibold">{toastMessage}</span>
        </div>
      )}

      {/* MAIN CONTENT */}
      <main className="w-full pt-16 bg-surface min-h-[calc(100vh-14rem)] flex-1">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 py-space-lg w-full">
          {/* 1. Stepper Alur Pemesanan Nusabook */}
          <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm mb-space-lg">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-space-sm relative">
              {/* Step 1: Completed */}
              <div className="flex items-center gap-space-sm">
                <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-on-primary shrink-0">
                  <MaterialIcon name="check" className="text-[18px]" />
                </div>
                <div className="min-w-0">
                  <p className="font-caption text-caption text-outline uppercase tracking-wider">Langkah 1</p>
                  <p className="font-body-semibold text-body-semibold text-on-surface truncate font-bold">
                    Paket & Jadwal
                  </p>
                </div>
              </div>

              {/* Step 2: Completed */}
              <div className="flex items-center gap-space-sm">
                <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-on-primary shrink-0">
                  <MaterialIcon name="check" className="text-[18px]" />
                </div>
                <div className="min-w-0">
                  <p className="font-caption text-caption text-outline uppercase tracking-wider">Langkah 2</p>
                  <p className="font-body-semibold text-body-semibold text-on-surface truncate font-bold">
                    Data & Manifes
                  </p>
                </div>
              </div>

              {/* Step 3: Active */}
              <div className="flex items-center gap-space-sm bg-primary-fixed/30 p-space-xs rounded-lg">
                <div className="w-8 h-8 rounded-full bg-primary-container flex items-center justify-center text-on-primary shrink-0 ring-4 ring-primary-fixed font-bold">
                  3
                </div>
                <div className="min-w-0">
                  <span className="font-micro-badge text-micro-badge font-bold uppercase tracking-wider text-primary">
                    Sedang Berlangsung
                  </span>
                  <p className="font-body-semibold text-body-semibold text-primary truncate font-bold">
                    Pembayaran
                  </p>
                </div>
              </div>

              {/* Step 4: Pending */}
              <div className="flex items-center gap-space-sm opacity-60">
                <div className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-outline shrink-0 font-bold">
                  4
                </div>
                <div className="min-w-0">
                  <p className="font-caption text-caption text-outline uppercase tracking-wider">Langkah 4</p>
                  <p className="font-body-semibold text-body-semibold text-on-surface-variant truncate">
                    E-Tiket & Konfirmasi
                  </p>
                </div>
              </div>
            </div>
          </div>

          {(paymentStatus === "EXPIRED" || paymentStatus === "PAID_AFTER_EXPIRED" || paymentStatus === "CANCELLED") && (
            <div
              className={`rounded-xl p-space-md mb-space-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-space-md ${
                paymentStatus === "PAID_AFTER_EXPIRED"
                  ? "bg-amber-50 border-amber-300 text-amber-950"
                  : "bg-error-container border-error/30 text-on-error-container"
              }`}
            >
              <div className="flex items-start gap-space-sm">
                <MaterialIcon
                  name={paymentStatus === "PAID_AFTER_EXPIRED" ? "currency_exchange" : "event_busy"}
                  className="text-[24px] shrink-0 mt-0.5"
                />
                <div>
                  <h2 className="font-title-sm text-title-sm font-bold">
                    {paymentStatus === "PAID_AFTER_EXPIRED"
                      ? "Pembayaran Masuk Setelah Batas Waktu Habis (PAID_AFTER_EXPIRED)"
                      : "Waktu Pembayaran Habis & Kuota Dilepas"}
                  </h2>
                  <p className="font-caption text-caption mt-1">
                    {paymentStatus === "PAID_AFTER_EXPIRED"
                      ? "Pembayaran Anda tercatat masuk setelah batas waktu 20 menit berakhir sehingga kursi telah dilepas kembali. Dana Anda aman dan ditandai untuk peninjauan atau refund penuh oleh Admin."
                      : "Batas waktu pembayaran QRIS telah berakhir dan kuota kursi dilepas otomatis. Jangan lakukan transfer pada tagihan ini; silakan buat reservasi baru."}
                  </p>
                </div>
              </div>
              <Link
                href="/explore"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary font-caption text-caption font-bold shrink-0"
              >
                <span>Cari Jadwal Baru</span>
                <MaterialIcon name="arrow_forward" className="text-[16px]" />
              </Link>
            </div>
          )}

          {/* 2. Header & Banner Status Reservasi + Countdown Timer */}
          <div className="bg-surface-container-lowest rounded-xl p-space-md lg:p-space-lg shadow-sm mb-space-lg">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
              {/* Left: Status & Booking Code */}
              <div className="flex flex-col gap-space-xs">
                <div className="flex flex-wrap items-center gap-space-sm">
                  {paymentStatus === "WAITING_VERIFICATION" ? (
                    <div className="inline-flex items-center gap-space-xs bg-sky-50 text-sky-800 border border-sky-200 px-space-sm py-1 rounded-full">
                      <MaterialIcon name="hourglass_top" className="text-sm text-sky-600" />
                      <span className="font-caption text-caption font-bold">
                        Menunggu Verifikasi Admin
                      </span>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-space-xs bg-[#fffbeb] text-[#d97706] px-space-sm py-1 rounded-full">
                      <span className="w-2.5 h-2.5 rounded-full bg-secondary-container animate-ping" />
                      <span className="font-caption text-caption font-semibold font-bold">
                        Menunggu Pembayaran
                      </span>
                    </div>
                  )}
                  <span className="font-caption text-caption text-outline">|</span>
                  <span className="font-caption text-caption text-on-surface-variant">
                    Metode: <strong className="text-on-surface">{currentMethod.name}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-space-sm mt-1">
                  <span className="font-caption text-caption text-on-surface-variant">Kode Reservasi:</span>
                  <span className="font-title-md text-title-md font-bold text-primary tracking-wide">
                    {bookingCode}
                  </span>
                  <button
                    className="inline-flex items-center gap-1 text-primary hover:text-primary-container p-1 rounded hover:bg-surface-container-low transition-colors font-bold"
                    onClick={() => copyToClipboard(bookingCode, "Kode Booking berhasil disalin!")}
                    type="button"
                  >
                    <MaterialIcon name="content_copy" className="text-[18px]" />
                    <span className="font-caption text-caption font-semibold">Salin</span>
                  </button>
                </div>
              </div>

              {/* Right: Real-time Quota TTL Countdown Card */}
              {paymentStatus === "WAITING_VERIFICATION" ? (
                <div className="bg-sky-50 border border-sky-200 p-space-sm lg:p-space-md rounded-xl flex flex-col justify-center min-w-[280px]">
                  <div className="flex items-center justify-between gap-space-md mb-1">
                    <div className="flex items-center gap-space-xs text-sky-800 font-bold">
                      <MaterialIcon name="verified_user" className="text-[18px]" />
                      <span className="font-caption text-caption uppercase tracking-wider">Status Antrean</span>
                    </div>
                    <span className="font-caption text-caption font-bold text-sky-700">
                      Bukti Terkirim
                    </span>
                  </div>
                  <p className="font-caption text-caption text-sky-900 leading-tight">
                    Kuota kursi Anda diamankan selama proses verifikasi Admin / Super Admin.
                  </p>
                </div>
              ) : (
                <div className="bg-secondary-fixed/40 p-space-sm lg:p-space-md rounded-xl flex flex-col justify-center min-w-[280px]">
                  <div className="flex items-center justify-between gap-space-md mb-1">
                    <div className="flex items-center gap-space-xs text-secondary font-bold">
                      <MaterialIcon name="timer" className="text-[18px]" />
                      <span className="font-caption text-caption uppercase tracking-wider">Sisa Waktu</span>
                    </div>
                    <span className="font-title-md text-title-md font-bold text-secondary tracking-widest font-mono">
                      {formatClock(totalSeconds)}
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
              )}
            </div>
          </div>

          {/* Main Two-Column Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
            {/* LEFT COLUMN: Instruction, Gateway Details, Interactive Accordion (8 Cols) */}
            <div className="lg:col-span-8 flex flex-col gap-space-lg">
              {/* 3. Kartu Instruksi Pembayaran Utama */}
              <div className="bg-surface-container-lowest rounded-xl p-space-md lg:p-space-lg shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-space-md gap-space-sm border-b border-surface-container-low">
                  <div className="flex items-center gap-space-md">
                    <div className="h-12 w-20 bg-surface-container-low rounded-lg flex items-center justify-center p-2 shadow-xs">
                      <span className="font-headline-sm text-headline-sm font-bold text-primary tracking-tighter">
                        {agentBankName}
                      </span>
                    </div>
                    <div>
                      <h2 className="font-title-md text-title-md font-bold text-on-surface">
                        {currentMethod.type === "QRIS" ? "Pembayaran QRIS Nasional" : `Transfer Rekening ${currentMethod.bankCode}`}
                      </h2>
                      <div className="flex items-center gap-space-xs mt-0.5">
                        <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                        <span className="font-caption text-caption text-[#059669] font-semibold font-bold">
                          Verifikasi Otomatis &amp; Manual
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsChangeMethodOpen(true)}
                    className="self-start sm:self-center font-caption text-caption font-semibold text-primary hover:text-primary-container bg-surface-container-low hover:bg-surface-container px-space-sm py-1.5 rounded-lg transition-colors inline-flex items-center gap-1 font-bold cursor-pointer"
                    type="button"
                  >
                    <span>Ganti Metode</span>
                    <MaterialIcon name="swap_horiz" className="text-[16px]" />
                  </button>
                </div>

                {/* VA & Nominal Information Blocks */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md mt-space-md">
                  {/* Box 1: Nomor Rekening / QRIS Code */}
                  <div className="bg-surface-container-low p-space-md rounded-xl flex flex-col justify-between">
                    {currentMethod.type === "QRIS" ? (
                      <div className="flex flex-col items-center text-center">
                        <span className="text-xs font-bold text-outline uppercase tracking-wider block mb-1">
                          Scan Kode QRIS Statis Nasional
                        </span>
                        <span className="text-sm font-extrabold text-primary">
                          MBL760134*Gerai NA
                        </span>
                        <span className="text-[11px] font-mono text-on-surface-variant mb-2">
                          NMID: ID1024321643065 • Dicetak oleh: 93600022
                        </span>
                        <div className="bg-white p-2.5 rounded-xl border border-outline-variant/40 shadow-sm flex flex-col items-center w-full max-w-[270px]">
                          <img
                            src="/images/qris-gerai-na.jpeg"
                            alt={`QRIS MBL760134*Gerai NA untuk pesanan ${bookingCode}`}
                            className="w-full h-auto object-contain rounded-lg"
                          />
                        </div>
                        <div className="mt-2.5 w-full rounded-lg bg-primary/5 border border-primary/20 px-3 py-2 text-[11px] text-on-surface">
                          Pastikan nama merchant yang muncul di aplikasi e-wallet/m-banking Anda adalah{" "}
                          <strong className="text-primary">MBL760134*Gerai NA</strong>.
                        </div>
                        <button
                          className="mt-3 w-full min-h-[44px] bg-primary hover:bg-primary/90 text-on-primary font-semibold text-xs py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors font-bold cursor-pointer shadow-xs disabled:opacity-60"
                          onClick={handleDownloadQris}
                          disabled={isDownloadingQris}
                          type="button"
                        >
                          <MaterialIcon name="download" className="text-base" />
                          <span>
                            {isDownloadingQris
                              ? "Menyiapkan Gambar..."
                              : "Simpan / Download Gambar QRIS"}
                          </span>
                        </button>
                        <span className="text-[11px] text-outline mt-1.5">
                          Bayar dari HP yang sama? Simpan gambar lalu upload dari Galeri di menu Scan QRIS.
                        </span>
                      </div>
                    ) : (
                      <>
                        <div>
                          <span className="font-caption text-caption text-outline font-semibold uppercase tracking-wider block font-bold">
                            Nomor Virtual Account / Referensi ({currentMethod.bankCode})
                          </span>
                          <span className="font-headline-md text-2xl font-bold text-on-surface tracking-wider mt-1 block select-all font-mono">
                            {agentBankAccountNumber || currentMethod.accountNumber || "Menunggu nomor VA gateway"}
                          </span>
                          <span className="font-caption text-caption text-on-surface-variant block mt-0.5">
                            Atas Nama: <strong>{currentMethod.accountName}</strong>
                          </span>
                        </div>
                        <button
                          className="mt-space-md w-full bg-surface-container hover:bg-surface-container-high text-primary font-body-semibold text-body-semibold py-2 px-space-sm rounded-lg flex items-center justify-center gap-space-xs transition-colors font-bold cursor-pointer disabled:opacity-50"
                          disabled={!agentBankAccountNumber}
                          onClick={() =>
                            copyToClipboard(
                              agentBankAccountNumber || "",
                              "Nomor Virtual Account berhasil disalin!"
                            )
                          }
                          type="button"
                        >
                          <MaterialIcon name="copy_all" className="text-[18px]" />
                          <span>Salin Nomor Virtual Account</span>
                        </button>
                      </>
                    )}
                  </div>

                  {/* Box 2: Total Pembayaran */}
                  <div className="bg-surface-container-low p-space-md rounded-xl flex flex-col justify-between gap-4">
                    <div>
                      <span className="font-caption text-caption text-outline font-semibold uppercase tracking-wider block font-bold">
                        Total Nominal Persis
                      </span>
                      <span className="font-headline-md text-2xl sm:text-3xl font-extrabold text-secondary mt-1 block">
                        {isBookingLoading ? "Memuat..." : formatRupiah(totalAmount)}
                      </span>
                      <span className="font-caption text-caption text-[#059669] font-medium block mt-0.5 font-bold">
                        Masukkan nominal persis saat scan QRIS (tanpa biaya admin tambahan)
                      </span>
                      <button
                        className="mt-3 w-full min-h-[42px] bg-surface-container hover:bg-surface-container-high text-on-surface font-body-semibold text-body-semibold py-2 px-space-sm rounded-lg flex items-center justify-center gap-space-xs transition-colors font-bold cursor-pointer border border-outline-variant/30 disabled:opacity-50"
                        disabled={isBookingLoading || totalAmount <= 0}
                        onClick={() =>
                          copyToClipboard(
                            String(Math.round(Number(totalAmount || 0))),
                            `Nominal transfer ${formatRupiah(totalAmount)} disalin!`
                          )
                        }
                        type="button"
                      >
                        <MaterialIcon name="content_copy" className="text-[18px]" />
                        <span>Salin Nominal</span>
                      </button>
                    </div>

                    {/* Instruksi Singkat 3 Langkah */}
                    <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/30 p-3.5 text-left space-y-2">
                      <p className="text-xs font-bold text-on-surface uppercase tracking-wider">
                        3 Langkah Pembayaran QRIS
                      </p>
                      <ol className="space-y-1.5 text-xs text-on-surface-variant">
                        <li className="flex items-start gap-2">
                          <span className="w-5 h-5 rounded-full bg-primary text-on-primary text-[11px] font-bold flex items-center justify-center shrink-0">1</span>
                          <span>Scan atau simpan gambar QRIS <strong>MBL760134*Gerai NA</strong>.</span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span className="w-5 h-5 rounded-full bg-primary text-on-primary text-[11px] font-bold flex items-center justify-center shrink-0">2</span>
                          <span>Masukkan nominal persis <strong>{formatRupiah(totalAmount)}</strong> pada aplikasi e-wallet/m-banking.</span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span className="w-5 h-5 rounded-full bg-primary text-on-primary text-[11px] font-bold flex items-center justify-center shrink-0">3</span>
                          <span>Unggah screenshot bukti transfer di bawah ini.</span>
                        </li>
                      </ol>
                    </div>
                  </div>
                </div>

                {/* Form Upload Bukti Pembayaran / Status Menunggu Verifikasi */}
                <div className="mt-space-md rounded-xl border border-outline-variant/30 bg-surface-container-low p-space-md space-y-4">
                  {paymentRejectionReason && paymentStatus === "UNPAID" && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-800 flex items-start gap-2.5">
                      <MaterialIcon name="report" className="text-lg text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">Bukti Pembayaran Sebelumnya Ditolak Admin</p>
                        <p className="mt-0.5">
                          Alasan: <strong>{paymentRejectionReason}</strong>. Silakan unggah ulang screenshot bukti transfer yang jelas sebelum batas waktu berakhir.
                        </p>
                      </div>
                    </div>
                  )}

                  {paymentStatus === "WAITING_VERIFICATION" ? (
                    <div className="space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-100 text-sky-800 text-xs font-bold">
                            <MaterialIcon name="hourglass_top" className="text-sm" />
                            WAITING_VERIFICATION (Menunggu Verifikasi Admin)
                          </span>
                          <h3 className="text-sm font-bold text-on-surface mt-2">
                            Bukti Pembayaran Sudah Diterima
                          </h3>
                          <p className="text-xs text-on-surface-variant">
                            Tim Admin / Super Admin sedang memverifikasi mutasi QRIS untuk pesanan <strong>{bookingCode}</strong>.
                            {paymentProofUploadedAt && ` Diunggah pada ${new Date(paymentProofUploadedAt).toLocaleString("id-ID")}.`}
                          </p>
                        </div>
                        <Link
                          href="/account"
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary/90 shrink-0"
                        >
                          <MaterialIcon name="receipt_long" className="text-base" />
                          <span>Lihat Riwayat Pesanan</span>
                        </Link>
                      </div>

                      {paymentProofUrl && (
                        <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/30 p-3 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                          <img
                            src={resolveProofDisplayUrl(paymentProofUrl) || paymentProofUrl}
                            alt={`Bukti bayar ${bookingCode}`}
                            className="w-28 h-28 object-cover rounded-lg border border-outline-variant/30 bg-white shrink-0"
                          />
                          <div className="text-xs space-y-1">
                            <p className="font-bold text-on-surface">Preview Bukti Pembayaran Tersimpan</p>
                            <p className="text-on-surface-variant">
                              E-Tiket akan otomatis diterbitkan begitu Admin menyetujui bukti pembayaran ini.
                            </p>
                            <a
                              href={resolveProofDisplayUrl(paymentProofUrl) || paymentProofUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-primary font-bold hover:underline"
                            >
                              <span>Buka Gambar Penuh</span>
                              <MaterialIcon name="open_in_new" className="text-sm" />
                            </a>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : paymentStatus === "UNPAID" && totalSeconds > 0 ? (
                    <div className="space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-on-surface">
                            Upload Bukti Pembayaran QRIS
                          </h3>
                          <p className="text-xs text-on-surface-variant">
                            Format JPG, PNG, atau WEBP (maksimal 5 MB). Pastikan nominal &amp; status berhasil terlihat jelas.
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                        <label className="flex-1 flex items-center gap-3 px-4 py-3 rounded-xl border-2 border-dashed border-outline-variant/60 bg-surface-container-lowest hover:border-primary cursor-pointer transition-colors">
                          <MaterialIcon name="upload_file" className="text-2xl text-primary shrink-0" />
                          <div className="min-w-0 flex-1 text-xs">
                            <p className="font-bold text-on-surface truncate">
                              {proofFile ? proofFile.name : "Pilih file screenshot bukti transfer..."}
                            </p>
                            <p className="text-on-surface-variant">
                              {proofFile
                                ? `${(proofFile.size / 1024).toFixed(0)} KB`
                                : "Klik untuk memilih gambar dari galeri / komputer"}
                            </p>
                          </div>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handleSelectProofFile}
                            className="hidden"
                          />
                        </label>

                        <button
                          type="button"
                          disabled={!proofFile || isUploadingProof}
                          onClick={handleUploadProof}
                          className="px-5 py-3 min-h-[48px] rounded-xl bg-secondary-container hover:bg-secondary text-on-secondary text-xs font-bold shadow-sm transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                        >
                          <MaterialIcon
                            name={isUploadingProof ? "progress_activity" : "cloud_upload"}
                            className={`text-base ${isUploadingProof ? "animate-spin" : ""}`}
                          />
                          <span>{isUploadingProof ? "Mengunggah..." : "Kirim Bukti Pembayaran"}</span>
                        </button>
                      </div>

                      {proofPreviewUrl && (
                        <div className="flex items-center gap-3 p-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30">
                          <img
                            src={proofPreviewUrl}
                            alt="Preview bukti bayar"
                            className="w-16 h-16 object-cover rounded-lg border border-outline-variant/20"
                          />
                          <div className="text-xs text-on-surface-variant">
                            <p className="font-bold text-on-surface">Preview Siap Dikirim</p>
                            <p>Klik tombol &ldquo;Kirim Bukti Pembayaran&rdquo; untuk mengirim ke Admin.</p>
                          </div>
                        </div>
                      )}

                      {proofUploadError && (
                        <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                          {proofUploadError}
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>


              </div>

              {/* 4. Tab Panduan Pembayaran Interaktif */}
              <div className="bg-surface-container-lowest rounded-xl p-space-md lg:p-space-lg shadow-sm">
                <div className="flex items-center justify-between mb-space-md">
                  <h3 className="font-headline-sm text-headline-sm font-bold text-on-surface">
                    Panduan Langkah Pembayaran
                  </h3>
                  <span className="font-caption text-caption text-outline">Pilih Saluran {currentMethod.bankCode}</span>
                </div>

                {/* Segmented Tab Navigation */}
                <div className="flex items-center gap-space-xs overflow-x-auto pb-2">
                  {currentMethod.instructions.tabs.map((tab) => {
                    const isActive = (activeTab || "tab1") === tab.id;
                    return (
                      <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`px-space-md py-2 rounded-lg font-body-semibold text-body-semibold shrink-0 transition-all flex items-center gap-1 font-bold cursor-pointer ${
                          isActive
                            ? "text-on-primary bg-primary"
                            : "text-on-surface-variant bg-surface-container-low hover:bg-surface-container"
                        }`}
                        type="button"
                      >
                        <MaterialIcon name={tab.icon} className="text-[18px]" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Step Content Containers */}
                <div className="mt-space-md">
                  {(() => {
                    const currentTabKey = activeTab || "tab1";
                    const stepList = currentMethod.instructions.steps[currentTabKey] || currentMethod.instructions.steps["tab1"] || [];
                    return (
                      <div className="flex flex-col gap-space-sm">
                        {stepList.map((st) => (
                          <div key={st.step} className="flex items-start gap-space-md p-space-sm rounded-lg hover:bg-surface-container-low transition-colors">
                            <span className="w-6 h-6 rounded-full bg-primary-fixed text-primary font-body-semibold text-body-semibold flex items-center justify-center shrink-0 font-bold text-xs">
                              {st.step}
                            </span>
                            <div>
                              <h4 className="font-body-semibold text-body-semibold text-on-surface font-bold text-sm">
                                {st.title}
                              </h4>
                              <p className="font-caption text-caption text-on-surface-variant text-xs mt-0.5">
                                {st.desc}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* Fast Support Concierge Banner */}
                <div className="mt-space-lg bg-surface-container-low rounded-xl p-space-md flex flex-col sm:flex-row items-center justify-between gap-space-md">
                  <div className="flex items-center gap-space-sm">
                    <div className="w-10 h-10 rounded-full bg-[#10b981]/20 flex items-center justify-center text-[#059669]">
                      <MaterialIcon name="support_agent" className="text-[24px]" />
                    </div>
                    <div>
                      <p className="font-body-semibold text-body-semibold text-on-surface font-bold">
                        Butuh Panduan atau Kendala Bayar?
                      </p>
                      <p className="font-caption text-caption text-on-surface-variant">
                        Concierge resmi Nusabook siap membantu via WhatsApp 24/7 (Respon &lt; 2 menit)
                      </p>
                    </div>
                  </div>
                  <a
                    className="shrink-0 bg-[#059669] hover:bg-[#047857] text-white px-space-md py-2 rounded-lg font-body-semibold text-body-semibold inline-flex items-center gap-space-xs transition-colors shadow-xs font-bold"
                    href={buildCsWhatsappUrl(
                      `Halo Nusabook, saya butuh bantuan terkait pembayaran booking ${bookingCode}.`
                    )}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <MaterialIcon name="chat" className="text-[18px]" />
                    <span>WhatsApp Concierge</span>
                  </a>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Order Summary, Manifest & Action Control Sidebar (4 Cols) */}
            <div className="lg:col-span-4 flex flex-col gap-space-lg">
              {/* Order Summary Card */}
              <div className="bg-surface-container-lowest rounded-xl p-space-md shadow-sm">
                <h3 className="font-headline-sm text-headline-sm font-bold text-on-surface mb-space-sm">
                  Ringkasan Pesanan
                </h3>

                {/* Package Quick View */}
                <div className="relative rounded-lg overflow-hidden h-36 mb-space-md">
                  <img
                    alt={tripTitle}
                    className="w-full h-full object-cover"
                    src={tripThumbnailUrl}
                    onError={(e) => {
                      if (!e.currentTarget.dataset.fallbackApplied) {
                        e.currentTarget.dataset.fallbackApplied = "1";
                        e.currentTarget.src = "/images/trips/bromo-sunrise.jpg";
                      }
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-primary/90 via-primary/30 to-transparent flex flex-col justify-end p-space-sm text-on-primary">
                    <span className="font-micro-badge text-micro-badge uppercase tracking-wider font-bold text-secondary-fixed">
                      Reservasi Resmi
                    </span>
                    <h4 className="font-body-semibold text-body-semibold font-bold text-on-primary leading-tight">
                      {tripTitle}
                    </h4>
                  </div>
                </div>

                {/* Trip Specifications */}
                <div className="flex flex-col gap-space-xs text-on-surface-variant pb-space-sm">
                  <div className="flex items-center justify-between text-body-regular gap-2">
                    <span className="font-caption text-caption text-outline shrink-0">Operator Mitra:</span>
                    <span className="font-body-semibold text-body-semibold text-primary inline-flex items-center gap-1 font-bold text-right">
                      <span>{agentBusinessName}</span>
                      <MaterialIcon name="verified" className="text-[16px] text-primary shrink-0" />
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-body-regular gap-2">
                    <span className="font-caption text-caption text-outline shrink-0">Jadwal Keberangkatan:</span>
                    <span className="font-body-semibold text-body-semibold text-on-surface text-right font-bold">
                      {departureDateText}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-body-regular gap-2">
                    <span className="font-caption text-caption text-outline shrink-0">Titik Kumpul:</span>
                    <span className="font-body-semibold text-body-semibold text-on-surface text-right font-bold">
                      {meetingPoint}
                    </span>
                  </div>
                </div>

                {/* Passenger Manifest Accordion / List */}
                <div className="mt-space-sm bg-surface-container-low p-space-sm rounded-lg">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-caption text-caption font-bold text-on-surface uppercase tracking-wider flex items-center gap-1">
                      <MaterialIcon name="groups" className="text-[16px] text-primary" />
                      <span>Manifes Terdaftar ({paxCount} Pax)</span>
                    </span>
                  </div>
                  <div className="space-y-1.5 font-caption text-caption text-on-surface">
                    {passengersList.length > 0 ? (
                      passengersList.map((passenger, idx) => (
                        <div key={idx} className="bg-surface-container-lowest p-1.5 rounded flex items-center justify-between">
                          <div>
                            <p className="font-semibold text-on-surface font-bold">
                              {idx + 1}. {passenger.full_name}
                            </p>
                            {passenger.id_card_number && (
                              <p className="text-outline text-[11px]">
                                NIK: {passenger.id_card_number.slice(0, 4)}********{passenger.id_card_number.slice(-4)}
                              </p>
                            )}
                          </div>
                          <MaterialIcon name="check_circle" className="text-[16px] text-[#059669]" />
                        </div>
                      ))
                    ) : (
                      <div className="bg-surface-container-lowest p-2 rounded text-xs text-on-surface-variant">
                        {paxCount} Tiket Peserta Terkonfirmasi
                      </div>
                    )}
                  </div>
                </div>

                {/* Detailed Price Breakdown */}
                <div className="mt-space-md flex flex-col gap-1.5 text-on-surface-variant font-caption text-caption">
                  <div className="flex justify-between">
                    <span>{tripTitle} ({paxCount} Pax)</span>
                    <span className="font-semibold text-on-surface font-bold">{formatRupiah(totalAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Asuransi Keselamatan Perjalanan</span>
                    <span className="font-semibold text-[#059669] font-bold">Termasuk</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Fasilitas &amp; Retribusi Destinasi</span>
                    <span className="font-semibold text-[#059669] font-bold">Termasuk</span>
                  </div>
                </div>


                  {/* Grand Total Block */}
                  <div className="mt-space-sm pt-space-sm bg-surface-container-low p-space-sm rounded-lg flex items-center justify-between border-t border-surface-container-high">
                    <div>
                      <span className="font-caption text-caption text-outline block">Total Tagihan</span>
                      <span className="font-title-md text-title-md font-bold text-secondary">
                        {formatRupiah(totalAmount)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action Buttons Component */}
                <div className="mt-space-md flex flex-col gap-space-sm">
                  {/* Primary Action: Check Real-time Payment Status */}
                  <button
                    className="w-full bg-secondary-container hover:bg-secondary text-on-secondary font-headline-sm text-headline-sm py-3 px-space-md rounded-lg flex items-center justify-center gap-space-xs transition-all shadow-md active:scale-[0.99] relative overflow-hidden group font-bold disabled:opacity-50 cursor-pointer"
                    disabled={isChecking}
                    onClick={triggerCheckPayment}
                    type="button"
                  >
                    <MaterialIcon
                      name="sync"
                      className={`text-[20px] transition-transform ${isChecking ? "animate-spin" : "group-hover:rotate-180"}`}
                    />
                    <span className="font-body-semibold text-body-semibold font-bold">
                      {checkLabel}
                    </span>
                  </button>

                  <div className="flex items-center justify-center gap-2 py-1 text-xs text-slate-500 font-medium">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                    </span>
                    <span>Sinkronisasi otomatis aktif: Tiket langsung terbit begitu dana masuk</span>
                  </div>

                  {/* Cancel Button */}
                  <button
                    className="mt-1 font-caption text-caption text-outline hover:text-error text-center transition-colors cursor-pointer disabled:opacity-50"
                    disabled={isCancelling || paymentStatus !== "UNPAID"}
                    onClick={async () => {
                      if (
                        !confirm(
                          `Apakah Anda yakin ingin membatalkan pesanan ini? Kunci kuota untuk ${paxCount} kursi ${tripTitle} akan segera dilepaskan ke publik.`
                        )
                      ) {
                        return;
                      }
                      setIsCancelling(true);
                      try {
                        const res = await fetch(
                          `/api/bookings/${bookingCode}/cancel${getTokenQuery()}`,
                          { method: "POST" }
                        );
                        const json = await res.json().catch(() => null);
                        if (!res.ok) {
                          showToast(json?.error || "Gagal membatalkan pesanan.");
                          return;
                        }
                        setPaymentStatus("CANCELLED");
                        setTotalSeconds(0);
                        showToast("Pesanan dibatalkan dan kuota kursi dilepaskan kembali.");
                        setTimeout(() => router.push("/explore"), 1200);
                      } catch {
                        showToast("Gagal menghubungi server untuk membatalkan pesanan.");
                      } finally {
                        setIsCancelling(false);
                      }
                    }}
                    type="button"
                  >
                    {isCancelling ? "Membatalkan Pesanan..." : "Batalkan Pesanan & Lepas Kunci Kursi"}
                  </button>
                </div>
              </div>
            </div>
          </div>
      </main>

      {/* FOOTER */}
      <footer className="w-full bg-surface-container-low py-space-xl border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-6 lg:px-12 flex flex-col md:flex-row items-center justify-between gap-space-md text-on-surface-variant">
          <div className="flex items-center gap-space-sm">
            <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center font-bold text-lg shadow-xs">N</div>
            <span className="font-body-semibold text-body-semibold text-primary font-bold">
              Nusabook UMKM Pariwisata
            </span>
            <span className="font-caption text-caption text-outline">Program P2MW 2026</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-space-lg font-caption text-caption">
            <Link className="hover:text-on-surface transition-colors" href="/explore">
              Jelajah Paket Wisata
            </Link>
            <Link className="hover:text-on-surface transition-colors" href="/syarat-ketentuan">
              Syarat &amp; Ketentuan
            </Link>
            <Link className="hover:text-on-surface transition-colors" href="/kebijakan-refund">
              Kebijakan Refund
            </Link>
          </div>
          <div className="font-caption text-caption text-outline">© 2026 Nusabook Indonesia. Hak Cipta Dilindungi.</div>
        </div>
      </footer>
    
      {/* MODAL GANTI METODE PEMBAYARAN */}
      {isChangeMethodOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
        >
          <div className="bg-surface-container-lowest rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-outline-variant/30 flex flex-col gap-4">
            <div className="flex items-center justify-between pb-3 border-b border-surface-container">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold">
                  <MaterialIcon name="payment" className="text-xl" />
                </div>
                <h3 className="font-title-md text-title-md font-bold text-on-surface">
                  Pilih Metode Pembayaran
                </h3>
              </div>
              <button
                onClick={() => setIsChangeMethodOpen(false)}
                type="button"
                className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center text-outline transition-colors cursor-pointer"
              >
                <MaterialIcon name="close" className="text-xl" />
              </button>
            </div>

            <p className="text-xs text-on-surface-variant">
              Pilih salah satu metode pembayaran resmi bergaransi Escrow Nusabook berikut:
            </p>

            <div className="flex flex-col gap-2.5 max-h-80 overflow-y-auto pr-1">
              {PAYMENT_OPTIONS.map((opt) => {
                const isSelected = (selectedMethodId || "BCAVA") === opt.id;
                const isOverQrisLimit = opt.type === "QRIS" && totalAmount > 10_000_000;
                return (
                  <div
                    key={opt.id}
                    onClick={() => {
                      if (!isOverQrisLimit) setSelectedMethodId(opt.id);
                    }}
                    className={`flex items-start justify-between p-3.5 rounded-xl transition-all border ${
                      isOverQrisLimit
                        ? "bg-surface-container-low border-amber-200 opacity-60 cursor-not-allowed"
                        : isSelected
                          ? "bg-primary/5 border-primary ring-2 ring-primary/20 shadow-sm cursor-pointer"
                          : "bg-surface-container-low border-outline-variant/30 hover:border-outline-variant cursor-pointer"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center mt-0.5 shrink-0 ${
                        isSelected ? "border-primary bg-primary" : "border-outline-variant"
                      }`}>
                        {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                      </div>
                      <div className="flex flex-col">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-on-surface">{opt.name}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isOverQrisLimit
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {isOverQrisLimit ? "Batas Maks. Rp 10 Juta" : opt.badge}
                          </span>
                        </div>
                        <span className="text-xs text-on-surface-variant mt-0.5">
                          {isOverQrisLimit
                            ? "Nominal melebihi batas regulasi QRIS Bank Indonesia. Gunakan Virtual Account Bank."
                            : opt.instructions.tabs.map((t) => t.label).join(" • ")}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-surface-container">
              <button
                onClick={() => setIsChangeMethodOpen(false)}
                type="button"
                className="px-4 py-2 rounded-xl text-on-surface-variant hover:bg-surface-container font-semibold text-sm transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={() => handleApplyMethod(selectedMethodId)}
                type="button"
                className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-sm shadow-md transition-all cursor-pointer"
              >
                Gunakan Metode Ini
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
