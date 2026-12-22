import { NextResponse } from "next/server";
import {
  createAdminServiceClient,
  requireSuperAdmin,
} from "@/lib/admin/auth";
import { isSuperAdminRole } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { logUserActivity } from "@/lib/activity/logger";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    const { id } = await params;
    if (id === auth.userId) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Aksi ditolak: Super Admin tidak dapat mengubah atau menonaktifkan status akun sendiri.",
        },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = body.action === "reject" ? "reject" : "approve";
    const reason =
      typeof body.reason === "string" ? body.reason.trim().slice(0, 400) : "";

    if (action === "reject" && !reason) {
      return NextResponse.json(
        { success: false, error: "Catatan alasan penolakan wajib diisi." },
        { status: 400 }
      );
    }

    const serviceDb = createAdminServiceClient();
    const db = serviceDb || (await createClient());

    const { data: targetProfile, error: targetErr } = await (
      db.from("profiles") as any
    )
      .select("id, full_name, role")
      .eq("id", id)
      .maybeSingle();

    if (targetErr) {
      return NextResponse.json(
        { success: false, error: targetErr.message },
        { status: 400 }
      );
    }

    if (!targetProfile) {
      return NextResponse.json(
        { success: false, error: "Akun pengguna tidak ditemukan." },
        { status: 404 }
      );
    }

    if (isSuperAdminRole(targetProfile.role) && action === "reject") {
      return NextResponse.json(
        {
          success: false,
          error:
            "Aksi ditolak: Akun dengan role Super Admin tidak dapat ditolak atau dinonaktifkan.",
        },
        { status: 403 }
      );
    }

    const nextStatus = action === "approve" ? "VERIFIED" : "REJECTED";
    const nowIso = new Date().toISOString();

    const { data: updatedProfile, error: updateErr } = await (
      db.from("profiles") as any
    )
      .update({
        verification_status: nextStatus,
        verification_notes:
          action === "approve"
            ? reason || `Diverifikasi oleh ${auth.fullName}`
            : reason,
        verified_at: action === "approve" ? nowIso : null,
        verified_by: auth.userId,
        updated_at: nowIso,
      })
      .eq("id", id)
      .select(
        "id, full_name, phone_number, role, verification_status, verification_notes, verified_at"
      )
      .maybeSingle();

    if (updateErr) {
      return NextResponse.json(
        { success: false, error: updateErr.message },
        { status: 400 }
      );
    }

    if (!updatedProfile) {
      return NextResponse.json(
        { success: false, error: "Akun pengguna tidak ditemukan." },
        { status: 404 }
      );
    }

    // Sync Supabase Auth email confirmation strictly on approve when Service Role is active
    let authEmailSynced = false;
    if (action === "approve" && serviceDb) {
      try {
        const { error: authSyncErr } =
          await serviceDb.auth.admin.updateUserById(id, {
            email_confirm: true,
          });
        if (!authSyncErr) authEmailSynced = true;
      } catch {
        // Ignore if auth user record doesn't exist in partial staging DB
      }
    }

    await logUserActivity({
      userId: id,
      action: action === "approve" ? "ACCOUNT_VERIFIED" : "ACCOUNT_REJECTED",
      description:
        action === "approve"
          ? `Akun ${updatedProfile.full_name} diverifikasi oleh Super Admin`
          : `Verifikasi akun ${updatedProfile.full_name} ditolak: ${reason}`,
      metadata: {
        actorId: auth.userId,
        actorName: auth.fullName,
        verificationStatus: nextStatus,
        authEmailSynced,
      },
    });

    return NextResponse.json({
      success: true,
      message:
        action === "approve"
          ? `Akun ${updatedProfile.full_name} berhasil diverifikasi.`
          : `Verifikasi akun ${updatedProfile.full_name} ditolak.`,
      profile: updatedProfile,
      authEmailSynced,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
