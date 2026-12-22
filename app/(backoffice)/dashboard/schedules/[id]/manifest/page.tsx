import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getBackofficeContext } from "@/lib/backoffice/context";
import {
  PassengerTable,
  PassengerManifestData,
} from "@/components/manifest/passenger-table";
import { PrintButton } from "@/components/manifest/print-button";
import { BroadcastModal } from "@/components/manifest/broadcast-modal";
import { MaterialIcon } from "@/components/ui/icon";
import { maskNik } from "@/lib/security/pdp-crypto";

interface ManifestPageProps {
  params: Promise<{ id: string }>;
}

function formatDateIndo(dateStr?: string | null): string {
  if (!dateStr) return "-";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

export default async function ManifestPage({ params }: ManifestPageProps) {
  const { id } = await params;
  const { supabase, agent } = await getBackofficeContext();

  if (!agent) {
    redirect("/dashboard/profile");
  }

  const [{ data: scheduleRow }, { data: bookingsData }] = await Promise.all([
    supabase
      .from("trip_schedules")
      .select(
        "id, departure_date, return_date, total_quota, reserved_quota, booked_quota, status, tour_package:tour_packages(id, agent_id, title, destination_city, meeting_point)"
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("bookings")
      .select(
        "id, booking_code, customer_name, customer_whatsapp, payment_status, booking_passengers(id, full_name, gender, id_card_number, phone_number, is_checked_in, checked_in_at, special_notes)"
      )
      .eq("schedule_id", id)
      .eq("agent_id", agent.id)
      .eq("payment_status", "PAID")
      .order("created_at", { ascending: true }),
  ]);

  const rawSchedule = scheduleRow as any;
  const pkg = Array.isArray(rawSchedule?.tour_package)
    ? rawSchedule.tour_package[0]
    : rawSchedule?.tour_package;

  if (!rawSchedule || !pkg || pkg.agent_id !== agent.id) {
    notFound();
  }

  const passengers: PassengerManifestData[] = [];
  for (const booking of (bookingsData || []) as any[]) {
    const paxList = Array.isArray(booking.booking_passengers)
      ? booking.booking_passengers
      : [];
    for (const pax of paxList) {
      passengers.push({
        id: pax.id,
        bookingId: booking.id,
        fullName: pax.full_name || booking.customer_name || "Peserta",
        gender: pax.gender === "FEMALE" ? "FEMALE" : "MALE",
        idCardNumber: pax.id_card_number || null,
        phoneNumber: pax.phone_number || booking.customer_whatsapp || null,
        isCheckedIn: Boolean(pax.is_checked_in),
        checkedInAt: pax.checked_in_at || null,
        bookingCode: booking.booking_code,
        customerName: booking.customer_name,
        specialNotes: pax.special_notes || null,
      });
    }
  }

  const agentDetails = {
    businessName: agent.business_name,
    officeAddress: agent.office_address || "-",
    city: agent.city || "Indonesia",
    contact: agent.whatsapp_number || "-",
  };

  const scheduleDetails = {
    id: rawSchedule.id,
    title: pkg.title || "Paket Wisata",
    destination: pkg.destination_city || "-",
    departureDate: formatDateIndo(rawSchedule.departure_date),
    departureTime: "Sesuai Itinerary",
    meetingPoint: pkg.meeting_point || "-",
    totalQuota: Number(rawSchedule.total_quota || 0),
    bookedQuota: Number(rawSchedule.booked_quota || passengers.length),
    status: rawSchedule.status || "OPEN",
  };

  return (
    <div className="flex flex-col w-full gap-5 pb-10">
      {/* 1. TAMPILAN INTERAKTIF LAYAR */}
      <div className="flex flex-col w-full gap-5 print:hidden">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
          <Link href="/dashboard" className="hover:text-[#0D47A1] transition-colors">
            Dashboard
          </Link>
          <MaterialIcon name="chevron_right" className="text-sm text-slate-400" />
          <Link href="/dashboard/schedules" className="hover:text-[#0D47A1] transition-colors">
            Jadwal Keberangkatan
          </Link>
          <MaterialIcon name="chevron_right" className="text-sm text-slate-400" />
          <span className="font-semibold text-[#0D47A1]">Manifes Penumpang</span>
        </nav>

        <div className="bg-white rounded-xl p-5 sm:p-6 border border-slate-200/80 shadow-xs">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="bg-[#0D47A1] text-white text-[11px] font-bold px-2.5 py-0.5 rounded uppercase tracking-wider">
                  Manifes Gate Resmi
                </span>
                <span className="bg-blue-50 text-[#0D47A1] font-mono text-[11px] font-bold px-2 py-0.5 rounded border border-blue-200/60">
                  BATCH: {scheduleDetails.id.slice(0, 8).toUpperCase()}
                </span>
                <span className="bg-emerald-50 text-emerald-700 text-[11px] font-semibold px-2 py-0.5 rounded flex items-center gap-1 border border-emerald-200/60">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {scheduleDetails.status}
                </span>
              </div>

              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                Manifes Penumpang &amp; Presensi Keberangkatan
              </h1>

              <p className="text-xs sm:text-sm text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-slate-800">{scheduleDetails.title}</span>
                <span className="text-slate-300">•</span>
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <MaterialIcon name="calendar_today" className="text-sm text-slate-400" />
                  {scheduleDetails.departureDate}
                </span>
                <span className="text-slate-300">•</span>
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <MaterialIcon name="place" className="text-sm text-[#F57C00]" />
                  {scheduleDetails.meetingPoint}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 lg:pt-0">
              <PrintButton />

              <a
                href={`/api/manifest/${scheduleDetails.id}/pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors shadow-xs"
                title="Buka pratinjau lembar cetak standar A4 Landscape"
              >
                <MaterialIcon name="description" className="text-base text-[#0D47A1]" />
                <span>Format SIMAKSI</span>
              </a>

              <a
                href={`/api/manifest/export?scheduleId=${scheduleDetails.id}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors shadow-xs"
                title="Unduh data manifes dalam format spreadsheet CSV"
              >
                <MaterialIcon name="download" className="text-base text-[#0D47A1]" />
                <span>Unduh CSV</span>
              </a>

              <BroadcastModal
                scheduleTitle={scheduleDetails.title}
                departureDate={scheduleDetails.departureDate}
                departureTime={scheduleDetails.departureTime}
                meetingPoint={scheduleDetails.meetingPoint}
                passengers={passengers}
              />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-y-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#F57C00]" />
                <span className="font-semibold text-slate-800">
                  {scheduleDetails.bookedQuota} / {scheduleDetails.totalQuota} Kursi Terisi
                </span>
              </div>
              <span className="text-slate-300">|</span>
              <div className="flex items-center gap-1 text-slate-600">
                <MaterialIcon name="group" className="text-sm text-[#0D47A1]" />
                <span>{passengers.length} Peserta Lunas Tercatat</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
              <span>Sumber Data:</span>
              <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200/50">
                LIVE SUPABASE
              </span>
            </div>
          </div>
        </div>

        <div className="bg-[#0D47A1] text-white rounded-xl p-4 shadow-xs relative overflow-hidden">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-white/10 rounded-lg text-white shrink-0 mt-0.5">
              <MaterialIcon name="security" className="text-xl" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold tracking-tight">
                  Kepatuhan UU Perlindungan Data Pribadi (UU No. 27/2022)
                </h2>
                <span className="bg-white/20 text-white text-[10px] font-mono font-bold px-2 py-0.5 rounded uppercase">
                  AES-256 Terproteksi
                </span>
              </div>
              <p className="text-xs text-blue-100/90 leading-relaxed">
                Nomor Induk Kependudukan (NIK) penumpang disensor secara default demi menjaga
                kerahasiaan data identitas. Tampilkan data lengkap hanya untuk kebutuhan audit resmi
                di pos pintu masuk wisata.
              </p>
            </div>
          </div>
        </div>

        <PassengerTable
          initialPassengers={passengers}
          scheduleTitle={scheduleDetails.title}
          scheduleDate={scheduleDetails.departureDate}
          scheduleId={scheduleDetails.id}
        />
      </div>

      {/* 2. LAYOUT KHUSUS PRINT */}
      <div className="hidden print:block w-full text-slate-900 bg-white">
        <div className="border-b-2 border-slate-900 pb-3 mb-4 flex items-start justify-between">
          <div>
            <h2 className="text-xl font-extrabold uppercase tracking-tight text-slate-900">
              {agentDetails.businessName}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {agentDetails.officeAddress}
            </p>
            <p className="text-xs text-slate-600">
              Kontak Layanan: {agentDetails.contact}
            </p>
          </div>

          <div className="text-right">
            <h3 className="text-base font-bold uppercase tracking-wider text-[#0D47A1]">
              MANIFES PENUMPANG
            </h3>
            <p className="text-xs font-mono font-semibold text-slate-700 mt-0.5">
              BATCH ID: #{scheduleDetails.id.slice(0, 8).toUpperCase()}
            </p>
            <p className="text-[11px] text-slate-500">
              Tanggal Cetak: {new Date().toLocaleDateString("id-ID")}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs mb-4">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 block">
              Paket Wisata:
            </span>
            <span className="font-bold text-slate-900 block mt-0.5">
              {scheduleDetails.title}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 block">
              Tanggal Keberangkatan:
            </span>
            <span className="font-semibold text-slate-900 block mt-0.5">
              {scheduleDetails.departureDate}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 block">
              Titik Kumpul:
            </span>
            <span className="font-semibold text-slate-900 block mt-0.5">
              {scheduleDetails.meetingPoint}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500 block">
              Kapasitas Peserta:
            </span>
            <span className="font-bold text-slate-900 block mt-0.5">
              {scheduleDetails.bookedQuota} / {scheduleDetails.totalQuota} Pax Terdaftar
            </span>
          </div>
        </div>

        <table className="w-full text-left border-collapse border border-slate-300 text-xs mb-6">
          <thead>
            <tr className="bg-slate-100 text-slate-800 font-bold border-b border-slate-300 uppercase text-[10px]">
              <th className="py-2 px-2 border-r border-slate-300 text-center w-10">No</th>
              <th className="py-2 px-3 border-r border-slate-300 min-w-[150px]">Nama Peserta</th>
              <th className="py-2 px-3 border-r border-slate-300 min-w-[140px]">NIK</th>
              <th className="py-2 px-3 border-r border-slate-300 min-w-[120px]">No HP</th>
              <th className="py-2 px-3 border-r border-slate-300 w-24 text-center">Status</th>
              <th className="py-2 px-3 min-w-[110px] text-center">Tanda Tangan / Paraf</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {passengers.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-500">
                  Belum ada peserta terdaftar untuk jadwal keberangkatan ini.
                </td>
              </tr>
            ) : (
              passengers.map((p, idx) => (
                <tr key={p.id} className="border-b border-slate-200">
                  <td className="py-2 px-2 text-center font-bold border-r border-slate-200">
                    {idx + 1}
                  </td>
                  <td className="py-2 px-3 border-r border-slate-200">
                    <div className="font-bold text-slate-900">{p.fullName}</div>
                    <div className="text-[10px] text-slate-500">
                      {p.gender === "MALE" ? "Laki-laki" : "Perempuan"} | Booking: {p.bookingCode}
                    </div>
                  </td>
                  <td className="py-2 px-3 font-mono border-r border-slate-200">
                    {p.idCardNumber ? maskNik(p.idCardNumber) : "-"}
                  </td>
                  <td className="py-2 px-3 font-mono border-r border-slate-200">
                    {p.phoneNumber || "-"}
                  </td>
                  <td className="py-2 px-3 text-center border-r border-slate-200">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        p.isCheckedIn
                          ? "text-emerald-700 bg-emerald-50 border border-emerald-300"
                          : "text-slate-600 bg-slate-100"
                      }`}
                    >
                      {p.isCheckedIn ? "Hadir" : "Belum"}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-center h-10"></td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div className="flex items-end justify-between pt-2">
          <div className="max-w-md text-[10px] text-slate-500 space-y-1">
            <p className="font-bold text-slate-700 uppercase">
              Catatan Petugas Lapangan:
            </p>
            <p>
              1. Lembar manifes fisik wajib ditandatangani peserta saat briefing di meeting point.
            </p>
            <p>
              2. Data NIK digunakan untuk verifikasi perizinan wisata dan penerbitan asuransi resmi.
            </p>
          </div>

          <div className="text-center w-64 border border-slate-300 rounded-lg p-3 bg-slate-50">
            <p className="text-[11px] text-slate-600">
              {agentDetails.city}, {scheduleDetails.departureDate}
            </p>
            <p className="text-xs font-bold text-slate-800 mt-1">
              Tour Leader / Koordinator Lapangan
            </p>
            <div className="h-16"></div>
            <div className="border-t border-slate-800 mx-auto w-44 pt-1">
              <span className="text-xs font-bold text-slate-900 block">
                ( ..................................................... )
              </span>
              <span className="text-[10px] text-slate-500 block">
                Petugas Verifikasi Mitra Nusabook
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
