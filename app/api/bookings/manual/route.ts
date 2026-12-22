import { NextResponse } from "next/server";
import { processManualBooking } from "@/lib/bookings/manual-booking";
import { isSuperAdminRole, requireAgentOwner } from "@/lib/auth/guards";
import { getServerDbClient } from "@/lib/supabase/admin";
import { isScheduleDeparturePast, PLATFORM_FEE_RATE } from "@/lib/payment/pricing";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const guard = await requireAgentOwner(body?.agentId);
    if (!guard.ok) return guard.response;

    const targetAgentId = guard.agentId || body?.agentId;
    if (!targetAgentId) {
      return NextResponse.json(
        { success: false, error: "Identitas agen tidak valid." },
        { status: 403 }
      );
    }

    const supabase = await getServerDbClient();
    let authoritativeTotal = Number(body?.totalAmount || 0);
    let authoritativePricePerPax = 0;

    const dbAdapter = {
      async reserveAndConfirmQuota(scheduleId: string, pax: number): Promise<boolean> {
        const { data: schedule, error: schErr } = await (supabase.from("trip_schedules") as any)
          .select(
            "id, departure_date, price_per_pax, status, total_quota, reserved_quota, booked_quota, deleted_at, tour_packages!inner(agent_id, deleted_at)"
          )
          .eq("id", scheduleId)
          .is("deleted_at", null)
          .maybeSingle();

        if (schErr || !schedule || schedule.tour_packages?.deleted_at) {
          throw new Error("Jadwal keberangkatan tidak ditemukan di database.");
        }

        if (
          !isSuperAdminRole(guard.role) &&
          schedule.tour_packages?.agent_id !== targetAgentId
        ) {
          throw new Error("Akses ditolak: Jadwal bukan milik agen Anda.");
        }

        if (schedule.status !== "OPEN" || isScheduleDeparturePast(schedule.departure_date)) {
          return false;
        }

        const remaining =
          Number(schedule.total_quota || 0) -
          Number(schedule.reserved_quota || 0) -
          Number(schedule.booked_quota || 0);
        if (remaining < pax) {
          return false;
        }

        authoritativePricePerPax = Number(schedule.price_per_pax || 0);
        if (authoritativePricePerPax > 0) {
          authoritativeTotal = Math.round(authoritativePricePerPax * pax);
        }

        return true;
      },

      async insertBooking(record: any) {
        const finalTotal = authoritativeTotal > 0 ? authoritativeTotal : record.totalAmount;
        const unitPrice =
          authoritativePricePerPax > 0
            ? authoritativePricePerPax
            : Math.round(finalTotal / Math.max(1, record.paxCount));
        const platformFee = Math.round(finalTotal * PLATFORM_FEE_RATE);
        const agentPayoutAmount = Math.max(0, finalTotal - platformFee);
        const bookingId = crypto.randomUUID();

        const passengerRows = Array.isArray(record.passengers)
          ? record.passengers.map((p: any) => ({
              id: crypto.randomUUID(),
              full_name: p.fullName,
              id_card_number: p.idCardNumber || null,
              phone_number: p.phoneNumber || null,
              gender: p.gender || null,
              special_notes: p.specialNotes || null,
            }))
          : [];

        const { data: rpcResult, error: rpcErr } = await (supabase.rpc as any)(
          "create_manual_booking_atomic",
          {
            p_booking_id: bookingId,
            p_booking_code: record.bookingCode,
            p_agent_id: targetAgentId,
            p_schedule_id: record.scheduleId,
            p_customer_name: record.customerName,
            p_customer_email: record.customerEmail || "manual@nusabook.id",
            p_customer_whatsapp: record.customerPhone || "-",
            p_total_pax: record.paxCount,
            p_price_per_pax: unitPrice,
            p_total_amount: finalTotal,
            p_platform_fee: platformFee,
            p_agent_payout_amount: agentPayoutAmount,
            p_payment_method: record.paymentMethod || "CASH",
            p_passengers: passengerRows,
            p_raw_payload: record,
          }
        );

        if (rpcErr) {
          throw new Error(`Gagal menyimpan pesanan manual secara atomik: ${rpcErr.message}`);
        }

        if (!rpcResult?.ok) {
          throw new Error(rpcResult?.error || "Kuota tidak mencukupi.");
        }

        return {
          id: bookingId,
          totalAmount: finalTotal,
          ticketCode: rpcResult.ticketCode || null,
        };
      },
    };

    const result = await processManualBooking(
      {
        ...body,
        agentId: targetAgentId,
      },
      dbAdapter
    );
    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Gagal memproses booking manual" },
      { status: 400 }
    );
  }
}
