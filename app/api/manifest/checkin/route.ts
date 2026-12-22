import { NextResponse } from "next/server";
import { isSuperAdminRole, requireAgentOwner } from "@/lib/auth/guards";
import { getServerDbClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    const guard = await requireAgentOwner();
    if (!guard.ok) return guard.response;

    const body = await request.json();
    const { passengerId, isCheckedIn } = body;

    if (!passengerId || typeof isCheckedIn !== "boolean") {
      return NextResponse.json(
        { error: "Parameter passengerId dan isCheckedIn (boolean) wajib disertakan." },
        { status: 400 }
      );
    }

    const supabase = await getServerDbClient();

    // Verify passenger belongs to a PAID booking owned by this agent (or superadmin)
    const { data: passenger, error: checkError } = await (supabase.from("booking_passengers") as any)
      .select(`
        id,
        is_checked_in,
        checked_in_at,
        bookings!inner (
          id,
          agent_id,
          payment_status
        )
      `)
      .eq("id", passengerId)
      .maybeSingle();

    if (checkError || !passenger) {
      return NextResponse.json(
        { error: "Data penumpang tidak ditemukan." },
        { status: 404 }
      );
    }

    if (
      !isSuperAdminRole(guard.role) &&
      (!passenger.bookings || passenger.bookings.agent_id !== guard.agentId)
    ) {
      return NextResponse.json(
        { error: "Akses ditolak: Penumpang bukan berasal dari reservasi agen Anda." },
        { status: 403 }
      );
    }

    if (passenger.bookings.payment_status !== "PAID") {
      return NextResponse.json(
        { error: "Check-in hanya diizinkan untuk reservasi berstatus PAID." },
        { status: 409 }
      );
    }

    const checkedInAt = isCheckedIn ? new Date().toISOString() : null;

    const { error: updateError } = await (supabase.from("booking_passengers") as any)
      .update({
        is_checked_in: isCheckedIn,
        checked_in_at: checkedInAt,
      })
      .eq("id", passengerId);

    if (updateError) {
      return NextResponse.json(
        { error: "Gagal memperbarui status presensi di database." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      passenger: {
        id: passengerId,
        is_checked_in: isCheckedIn,
        checked_in_at: checkedInAt,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Terjadi kesalahan internal pada server." },
      { status: 500 }
    );
  }
}
