import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminServiceClient, requireSuperAdmin } from "@/lib/admin/auth";
import {
  getInfrastructureStatus,
  getPlatformSettings,
  normalizePlatformSettingsRow,
  validatePlatformSettingsInput,
  type PlatformSettings,
} from "@/lib/platform/settings";

export async function GET() {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    const settings = await getPlatformSettings();
    return NextResponse.json({
      success: true,
      settings,
      infrastructure: getInfrastructureStatus(),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal memuat pengaturan platform." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireSuperAdmin();
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    const body = (await request.json().catch(() => ({}))) as Partial<PlatformSettings>;
    const validation = validatePlatformSettingsInput(body);
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.error },
        { status: 400 }
      );
    }

    const current = await getPlatformSettings();
    const merged: PlatformSettings = {
      ...current,
      ...body,
      bankAccounts: Array.isArray(body.bankAccounts)
        ? body.bankAccounts.map((b, idx) => ({
            id: b.id || `bank-${idx + 1}`,
            bankName: String(b.bankName || "").trim(),
            accountNumber: String(b.accountNumber || "").trim(),
            accountName: String(b.accountName || "").trim(),
            isActive: b.isActive !== false,
          }))
        : current.bankAccounts,
    };

    const recheck = validatePlatformSettingsInput(merged);
    if (!recheck.valid) {
      return NextResponse.json(
        { success: false, error: recheck.error },
        { status: 400 }
      );
    }

    const db = createAdminServiceClient() || (await createClient());
    const nowIso = new Date().toISOString();

    const { data, error } = await (db.from("platform_settings") as any)
      .upsert(
        {
          id: "default",
          payment_mode: merged.paymentMode,
          qris_merchant_name: merged.qrisMerchantName.trim(),
          qris_nmid: merged.qrisNmid.trim(),
          qris_image_url: merged.qrisImageUrl.trim(),
          bank_accounts: merged.bankAccounts,
          unique_code_enabled: Boolean(merged.uniqueCodeEnabled),
          verification_sla_text: merged.verificationSlaText.trim(),
          platform_fee_percent: Number(merged.platformFeePercent),
          booking_ttl_minutes: Math.round(Number(merged.bookingTtlMinutes)),
          min_payout_amount: Number(merged.minPayoutAmount),
          require_agent_verification: Boolean(merged.requireAgentVerification),
          maintenance_mode: Boolean(merged.maintenanceMode),
          maintenance_message: merged.maintenanceMessage.trim(),
          support_whatsapp: merged.supportWhatsapp.trim(),
          support_email: merged.supportEmail.trim(),
          admin_alert_whatsapp: merged.adminAlertWhatsapp.trim(),
          admin_alert_email: merged.adminAlertEmail.trim(),
          updated_by: auth.userId,
          updated_at: nowIso,
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Pengaturan platform berhasil disimpan dan langsung aktif.",
      settings: normalizePlatformSettingsRow(data),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Gagal menyimpan pengaturan platform." },
      { status: 500 }
    );
  }
}
