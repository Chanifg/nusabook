import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasServiceRoleKey } from "@/lib/supabase/admin";
import { isSuperAdminRole, requireAgentOwner } from "@/lib/auth/guards";

interface FinancialExportRow {
  no: number;
  bookingCode: string;
  transactionDate: string;
  customerName: string;
  packageTitle: string;
  totalPax: number;
  totalAmount: number;
  platformFee: number;
  agentPayout: number;
  paymentStatus: string;
  escrowStatus: string;
}

function escapeCsv(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '""';
  const stringValue = String(value);
  if (stringValue.includes(",") || stringValue.includes('"') || stringValue.includes("\n")) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }
  return stringValue;
}

export async function GET() {
  try {
    const guard = await requireAgentOwner();
    if (!guard.ok) return guard.response;

    let rows: FinancialExportRow[] = [];
    const supabase = hasServiceRoleKey() ? createAdminClient() : await createClient();

    let bookingsQuery = (supabase.from("bookings") as any)
      .select(`
        id,
        booking_code,
        created_at,
        customer_name,
        total_pax,
        total_amount,
        platform_fee,
        agent_payout_amount,
        payment_status,
        trip_schedules (
          tour_packages (
            title
          )
        )
      `)
      .eq("payment_status", "PAID")
      .order("created_at", { ascending: false });

    if (!isSuperAdminRole(guard.role) && guard.agentId) {
      bookingsQuery = bookingsQuery.eq("agent_id", guard.agentId);
    }

    const { data: dbBookings } = await bookingsQuery;

    if (dbBookings && dbBookings.length > 0) {
      rows = dbBookings.map((b: any, index: number) => ({
        no: index + 1,
        bookingCode: b.booking_code || `NSB-${b.id.slice(0, 8)}`,
        transactionDate: b.created_at
          ? new Date(b.created_at).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })
          : new Date().toISOString().slice(0, 10),
        customerName: b.customer_name || "Wisatawan",
        packageTitle: b.trip_schedules?.tour_packages?.title || "Paket Wisata Nusantara",
        totalPax: Number(b.total_pax || 1),
        totalAmount: Number(b.total_amount || 0),
        platformFee: Number(b.platform_fee || Math.round((b.total_amount || 0) * 0.02)),
        agentPayout: Number(b.agent_payout_amount || Math.round((b.total_amount || 0) * 0.98)),
        paymentStatus: "LUNAS (PAID)",
        escrowStatus: "Tersimpan di Escrow Vault",
      }));
    }

    const headers = [
      "No",
      "Kode Reservasi",
      "Waktu Transaksi",
      "Nama Pemesan",
      "Paket Wisata",
      "Jumlah Pax",
      "Omzet Kotor (IDR)",
      "Fee Platform 2% (IDR)",
      "Hak Bersih Mitra 98% (IDR)",
      "Status Pembayaran",
      "Status Rekening Bersama Escrow",
    ];

    const csvLines = [headers.join(",")];

    for (const r of rows) {
      csvLines.push(
        [
          r.no,
          escapeCsv(r.bookingCode),
          escapeCsv(r.transactionDate),
          escapeCsv(r.customerName),
          escapeCsv(r.packageTitle),
          r.totalPax,
          r.totalAmount,
          r.platformFee,
          r.agentPayout,
          escapeCsv(r.paymentStatus),
          escapeCsv(r.escrowStatus),
        ].join(",")
      );
    }

    // Totals row
    const totalOmzet = rows.reduce((acc, cur) => acc + cur.totalAmount, 0);
    const totalFee = rows.reduce((acc, cur) => acc + cur.platformFee, 0);
    const totalNet = rows.reduce((acc, cur) => acc + cur.agentPayout, 0);
    const totalPaxSum = rows.reduce((acc, cur) => acc + cur.totalPax, 0);

    csvLines.push("");
    csvLines.push(`"TOTAL",,,,,"${totalPaxSum} Pax",${totalOmzet},${totalFee},${totalNet},,`);

    // Prepend UTF-8 BOM (\uFEFF) for Microsoft Excel compatibility
    const csvContent = "\uFEFF" + csvLines.join("\r\n");
    const currentDate = new Date().toISOString().split("T")[0];

    return new Response(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="rekap-keuangan-nusabook-${currentDate}.csv"`,
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (err) {
    console.error("Gagal export rekap keuangan:", err);
    return NextResponse.json(
      { error: "Gagal membuat rekap finansial CSV." },
      { status: 500 }
    );
  }
}

