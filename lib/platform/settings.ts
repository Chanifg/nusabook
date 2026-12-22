import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getPlatformPaymentAccounts } from "@/lib/payment/platform-accounts";

export type PaymentMode = "manual_transfer" | "tripay" | "mock";

export interface PlatformBankAccountSetting {
  id: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  isActive: boolean;
}

export interface PlatformSettings {
  id: string;
  paymentMode: PaymentMode;
  qrisMerchantName: string;
  qrisNmid: string;
  qrisImageUrl: string;
  bankAccounts: PlatformBankAccountSetting[];
  uniqueCodeEnabled: boolean;
  verificationSlaText: string;
  platformFeePercent: number;
  bookingTtlMinutes: number;
  minPayoutAmount: number;
  requireAgentVerification: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  supportWhatsapp: string;
  supportEmail: string;
  adminAlertWhatsapp: string;
  adminAlertEmail: string;
  updatedAt: string | null;
}

export interface PublicPlatformPaymentConfig {
  paymentMode: PaymentMode;
  qris: {
    merchantName: string;
    nmid: string;
    imageUrl: string;
  };
  banks: PlatformBankAccountSetting[];
  uniqueCodeEnabled: boolean;
  verificationSlaText: string;
  bookingTtlMinutes: number;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  supportWhatsapp: string;
  supportEmail: string;
}

export interface InfrastructureStatus {
  supabaseConnected: boolean;
  storageReady: boolean;
  tripayConfigured: boolean;
  fonnteConfigured: boolean;
  pdpEncryptionEnabled: boolean;
}

export function getDefaultPlatformSettings(): PlatformSettings {
  const fallbackAccounts = getPlatformPaymentAccounts();
  const envMode = process.env.PAYMENT_PROVIDER;
  const paymentMode: PaymentMode =
    envMode === "tripay" || envMode === "mock" || envMode === "manual_transfer"
      ? envMode
      : "manual_transfer";

  return {
    id: "default",
    paymentMode,
    qrisMerchantName: fallbackAccounts.qris.merchantName,
    qrisNmid: fallbackAccounts.qris.nmid,
    qrisImageUrl: fallbackAccounts.qris.imageUrl,
    bankAccounts: fallbackAccounts.banks.map((b) => ({
      ...b,
      isActive: true,
    })),
    uniqueCodeEnabled: true,
    verificationSlaText: fallbackAccounts.verificationSlaText,
    platformFeePercent: 2,
    bookingTtlMinutes: 20,
    minPayoutAmount: 50000,
    requireAgentVerification: true,
    maintenanceMode: false,
    maintenanceMessage:
      "Sistem sedang dalam pemeliharaan berkala. Silakan coba beberapa saat lagi.",
    supportWhatsapp: "",
    supportEmail: "",
    adminAlertWhatsapp: process.env.SUPERADMIN_ALERT_WHATSAPP || "",
    adminAlertEmail: process.env.SUPERADMIN_ALERT_EMAIL || "",
    updatedAt: null,
  };
}

function getServiceOrServerClient() {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceKey) {
    return createSupabaseJsClient<any>(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return null;
}

export function normalizePlatformSettingsRow(row: any): PlatformSettings {
  const defaults = getDefaultPlatformSettings();
  if (!row) return defaults;

  const rawBanks = Array.isArray(row.bank_accounts)
    ? row.bank_accounts
    : defaults.bankAccounts;

  const bankAccounts: PlatformBankAccountSetting[] = rawBanks
    .filter((b: any) => b && typeof b.bankName === "string")
    .map((b: any, idx: number) => ({
      id: String(b.id || `bank-${idx + 1}`),
      bankName: String(b.bankName || "").trim(),
      accountNumber: String(b.accountNumber || "").trim(),
      accountName: String(b.accountName || "").trim(),
      isActive: b.isActive !== false,
    }));

  const mode = row.payment_mode;
  const paymentMode: PaymentMode =
    mode === "manual_transfer" || mode === "tripay" || mode === "mock"
      ? mode
      : defaults.paymentMode;

  return {
    id: row.id || "default",
    paymentMode,
    qrisMerchantName: row.qris_merchant_name || defaults.qrisMerchantName,
    qrisNmid: row.qris_nmid || defaults.qrisNmid,
    qrisImageUrl: row.qris_image_url || defaults.qrisImageUrl,
    bankAccounts: bankAccounts.length > 0 ? bankAccounts : defaults.bankAccounts,
    uniqueCodeEnabled:
      row.unique_code_enabled !== undefined
        ? Boolean(row.unique_code_enabled)
        : defaults.uniqueCodeEnabled,
    verificationSlaText:
      row.verification_sla_text || defaults.verificationSlaText,
    platformFeePercent: Number(
      row.platform_fee_percent ?? defaults.platformFeePercent
    ),
    bookingTtlMinutes: Number(
      row.booking_ttl_minutes ?? defaults.bookingTtlMinutes
    ),
    minPayoutAmount: Number(row.min_payout_amount ?? defaults.minPayoutAmount),
    requireAgentVerification:
      row.require_agent_verification !== undefined
        ? Boolean(row.require_agent_verification)
        : defaults.requireAgentVerification,
    maintenanceMode: Boolean(row.maintenance_mode),
    maintenanceMessage:
      row.maintenance_message || defaults.maintenanceMessage,
    supportWhatsapp: row.support_whatsapp || "",
    supportEmail: row.support_email || "",
    adminAlertWhatsapp:
      row.admin_alert_whatsapp || defaults.adminAlertWhatsapp,
    adminAlertEmail: row.admin_alert_email || defaults.adminAlertEmail,
    updatedAt: row.updated_at || null,
  };
}

export async function getPlatformSettings(): Promise<PlatformSettings> {
  try {
    const db = getServiceOrServerClient() || (await createClient());
    const { data, error } = await (db.from("platform_settings") as any)
      .select("*")
      .eq("id", "default")
      .maybeSingle();

    if (error || !data) {
      return getDefaultPlatformSettings();
    }
    return normalizePlatformSettingsRow(data);
  } catch {
    return getDefaultPlatformSettings();
  }
}

export function toPublicPaymentConfig(
  settings: PlatformSettings
): PublicPlatformPaymentConfig {
  return {
    paymentMode: settings.paymentMode,
    qris: {
      merchantName: settings.qrisMerchantName,
      nmid: settings.qrisNmid,
      imageUrl: settings.qrisImageUrl,
    },
    banks: settings.bankAccounts.filter((b) => b.isActive),
    uniqueCodeEnabled: settings.uniqueCodeEnabled,
    verificationSlaText: settings.verificationSlaText,
    bookingTtlMinutes: settings.bookingTtlMinutes,
    maintenanceMode: settings.maintenanceMode,
    maintenanceMessage: settings.maintenanceMessage,
    supportWhatsapp: settings.supportWhatsapp,
    supportEmail: settings.supportEmail,
  };
}

export function getInfrastructureStatus(): InfrastructureStatus {
  return {
    supabaseConnected: Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ),
    storageReady: true,
    tripayConfigured: Boolean(
      process.env.TRIPAY_API_KEY && process.env.TRIPAY_PRIVATE_KEY
    ),
    fonnteConfigured: Boolean(process.env.FONNTE_TOKEN),
    pdpEncryptionEnabled: true,
  };
}

export function validatePlatformSettingsInput(
  input: Partial<PlatformSettings>
): { valid: true } | { valid: false; error: string } {
  if (
    input.paymentMode !== undefined &&
    !["manual_transfer", "tripay", "mock"].includes(input.paymentMode)
  ) {
    return { valid: false, error: "Mode pembayaran tidak valid." };
  }

  if (input.platformFeePercent !== undefined) {
    const fee = Number(input.platformFeePercent);
    if (!Number.isFinite(fee) || fee < 0 || fee > 30) {
      return {
        valid: false,
        error: "Tarif komisi platform harus antara 0% hingga 30%.",
      };
    }
  }

  if (input.bookingTtlMinutes !== undefined) {
    const ttl = Number(input.bookingTtlMinutes);
    if (!Number.isFinite(ttl) || ttl < 5 || ttl > 1440) {
      return {
        valid: false,
        error: "Batas waktu pembayaran (TTL) harus antara 5 hingga 1440 menit.",
      };
    }
  }

  if (input.minPayoutAmount !== undefined) {
    const minPayout = Number(input.minPayoutAmount);
    if (!Number.isFinite(minPayout) || minPayout < 0) {
      return {
        valid: false,
        error: "Minimal penarikan payout tidak boleh bernilai negatif.",
      };
    }
  }

  if (
    input.paymentMode === "manual_transfer" &&
    Array.isArray(input.bankAccounts)
  ) {
    const activeBanks = input.bankAccounts.filter(
      (b) =>
        b.isActive &&
        b.bankName?.trim() &&
        b.accountNumber?.trim() &&
        b.accountName?.trim()
    );
    if (activeBanks.length === 0) {
      return {
        valid: false,
        error:
          "Minimal 1 rekening bank aktif wajib diisi saat mode Manual Transfer digunakan.",
      };
    }
  }

  return { valid: true };
}
