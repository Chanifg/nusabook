import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { hasServiceRoleKey } from "@/lib/supabase/admin";
import { calculateSettlement } from "@/lib/admin/settlement";
import {
  getInfrastructureStatus,
  getPlatformSettings,
  type InfrastructureStatus,
  type PlatformSettings,
} from "@/lib/platform/settings";

export interface AdminAuthSuccess {
  ok: true;
  userId: string;
  email: string | undefined;
  fullName: string;
}

export interface AdminAuthFailure {
  ok: false;
  status: 401 | 403;
  error: string;
}

export type AdminAuthResult = AdminAuthSuccess | AdminAuthFailure;

export async function requireSuperAdmin(): Promise<AdminAuthResult> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      ok: false,
      status: 401,
      error: "Sesi tidak valid. Silakan masuk terlebih dahulu.",
    };
  }

  const { data: profile } = (await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .maybeSingle()) as any;

  if (profile?.role !== "superadmin") {
    return {
      ok: false,
      status: 403,
      error: "Akses ditolak: Hanya Super Admin yang berwenang.",
    };
  }

  return {
    ok: true,
    userId: user.id,
    email: user.email,
    fullName: profile?.full_name || "Super Admin Nusabook",
  };
}

export function createAdminServiceClient() {
  const { url } = getSupabasePublicConfig();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (hasServiceRoleKey() && serviceKey) {
    return createSupabaseJsClient<any>(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  return null;
}

export interface AdminAgentRecord {
  id: string;
  businessName: string;
  slug: string;
  ownerName: string;
  ownerPhone: string;
  city: string;
  officeAddress: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  joinedDate: string;
  isVerified: boolean;
  isActive: boolean;
  packageCount: number;
  totalBooking: number;
  totalGmv: number;
}

export interface AdminPayoutRecord {
  id: string;
  agentId: string;
  agentName: string;
  amount: number;
  platformFee: number;
  netPayout: number;
  bankName: string;
  bankAccountNumber: string;
  bankAccountName: string;
  status: "REQUESTED" | "APPROVED" | "TRANSFERRED" | "REJECTED";
  bankReferenceNumber: string | null;
  requestedAt: string;
  processedAt: string | null;
  notes: string | null;
}

export interface AdminBookingRecord {
  id: string;
  bookingCode: string;
  agentId: string;
  agentName: string;
  customerName: string;
  customerEmail: string;
  paxCount: number;
  totalAmount: number;
  uniqueCode: number;
  payableAmount: number;
  platformFee: number;
  agentPayoutAmount: number;
  paymentStatus: string;
  paymentMethod: string | null;
  paymentProofUrl: string | null;
  paymentProofUploadedAt: string | null;
  paymentRejectionReason: string | null;
  isManualEntry: boolean;
  createdAt: string;
}

export interface AdminDashboardPayload {
  agents: AdminAgentRecord[];
  payouts: AdminPayoutRecord[];
  bookings: AdminBookingRecord[];
  metrics: {
    totalAgents: number;
    verifiedAgents: number;
    unverifiedAgents: number;
    activeAgents: number;
    totalBookings: number;
    paidBookings: number;
    pendingPaymentCount: number;
    totalGmv: number;
    totalPlatformFee: number;
    totalAgentEscrow: number;
    pendingPayoutCount: number;
    pendingPayoutAmount: number;
  };
  platformConfig: {
    platformFeePercent: number;
    bookingTtlMinutes: number;
    paymentProvider: string;
    notificationProvider: string;
    pdpEncryptionEnabled: boolean;
  };
  platformSettings: PlatformSettings;
  infrastructure: InfrastructureStatus;
  syncedAt: string;
}

export async function loadAdminDashboardData(): Promise<AdminDashboardPayload> {
  const serviceClient = createAdminServiceClient();
  const db = serviceClient || (await createClient());

  const [agentsRes, packagesRes, bookingsRes, payoutsRes, platformSettings] =
    await Promise.all([
    db
      .from("travel_agents")
      .select(
        "id, owner_id, business_name, slug, office_address, city, whatsapp_number, bank_name, bank_account_number, bank_account_name, is_verified, is_active, created_at, profiles(full_name, phone_number)"
      )
      .order("created_at", { ascending: false }),
    db.from("tour_packages").select("id, agent_id"),
    db
      .from("bookings")
      .select(
        "id, booking_code, agent_id, customer_name, customer_email, total_pax, total_amount, unique_code, payable_amount, platform_fee, agent_payout_amount, payment_status, payment_method, payment_proof_url, payment_proof_uploaded_at, payment_rejection_reason, is_manual_entry, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(200),
    db
      .from("agent_payouts")
      .select(
        "id, agent_id, amount, bank_name, bank_account_number, bank_account_name, status, bank_reference_number, requested_at, processed_at, notes"
      )
      .order("requested_at", { ascending: false })
      .limit(100),
    getPlatformSettings(),
  ]);

  const rawAgents = (agentsRes.data || []) as any[];
  const rawPackages = (packagesRes.data || []) as any[];
  const rawBookings = (bookingsRes.data || []) as any[];
  const rawPayouts = (payoutsRes.data || []) as any[];

  const agentNameMap = new Map<string, string>();
  const packageCountByAgent = new Map<string, number>();
  const bookingStatsByAgent = new Map<string, { count: number; gmv: number }>();

  for (const pkg of rawPackages) {
    packageCountByAgent.set(
      pkg.agent_id,
      (packageCountByAgent.get(pkg.agent_id) || 0) + 1
    );
  }

  for (const b of rawBookings) {
    const prev = bookingStatsByAgent.get(b.agent_id) || { count: 0, gmv: 0 };
    const isPaid = b.payment_status === "PAID";
    bookingStatsByAgent.set(b.agent_id, {
      count: prev.count + 1,
      gmv: prev.gmv + (isPaid ? Number(b.total_amount || 0) : 0),
    });
  }

  const agents: AdminAgentRecord[] = rawAgents.map((a) => {
    agentNameMap.set(a.id, a.business_name);
    const profileObj = Array.isArray(a.profiles) ? a.profiles[0] : a.profiles;
    const stats = bookingStatsByAgent.get(a.id) || { count: 0, gmv: 0 };
    return {
      id: a.id,
      businessName: a.business_name,
      slug: a.slug,
      ownerName: profileObj?.full_name || a.bank_account_name || "Pemilik Agen",
      ownerPhone: a.whatsapp_number || profileObj?.phone_number || "-",
      city: a.city || "-",
      officeAddress: a.office_address || "-",
      bankName: a.bank_name || "-",
      bankAccountNumber: a.bank_account_number || "-",
      bankAccountName: a.bank_account_name || "-",
      joinedDate: a.created_at,
      isVerified: Boolean(a.is_verified),
      isActive: Boolean(a.is_active),
      packageCount: packageCountByAgent.get(a.id) || 0,
      totalBooking: stats.count,
      totalGmv: stats.gmv,
    };
  });

  const payouts: AdminPayoutRecord[] = rawPayouts.map((p) => {
    const amount = Number(p.amount || 0);
    const settlement = calculateSettlement(Math.max(0, amount));
    return {
      id: p.id,
      agentId: p.agent_id,
      agentName: agentNameMap.get(p.agent_id) || "Mitra Agen",
      amount,
      platformFee: settlement.platformFee,
      netPayout: settlement.netPayout,
      bankName: p.bank_name,
      bankAccountNumber: p.bank_account_number,
      bankAccountName: p.bank_account_name,
      status: p.status,
      bankReferenceNumber: p.bank_reference_number || null,
      requestedAt: p.requested_at,
      processedAt: p.processed_at || null,
      notes: p.notes || null,
    };
  });

  const bookings: AdminBookingRecord[] = rawBookings.map((b) => {
    const totalAmount = Number(b.total_amount || 0);
    const uniqueCode = Number(b.unique_code || 0);
    return {
      id: b.id,
      bookingCode: b.booking_code,
      agentId: b.agent_id,
      agentName: agentNameMap.get(b.agent_id) || "Mitra Agen",
      customerName: b.customer_name,
      customerEmail: b.customer_email,
      paxCount: Number(b.total_pax || b.pax_count || 0),
      totalAmount,
      uniqueCode,
      payableAmount: Number(b.payable_amount || totalAmount + uniqueCode),
      platformFee: Number(b.platform_fee || 0),
      agentPayoutAmount: Number(b.agent_payout_amount || 0),
      paymentStatus: b.payment_status,
      paymentMethod: b.payment_method || null,
      paymentProofUrl: b.payment_proof_url || null,
      paymentProofUploadedAt: b.payment_proof_uploaded_at || null,
      paymentRejectionReason: b.payment_rejection_reason || null,
      isManualEntry: Boolean(b.is_manual_entry),
      createdAt: b.created_at,
    };
  });

  const paidList = bookings.filter((b) => b.paymentStatus === "PAID");
  const waitingPaymentList = bookings.filter(
    (b) => b.paymentStatus === "WAITING_VERIFICATION"
  );
  const pendingPayouts = payouts.filter((p) => p.status === "REQUESTED");

  return {
    agents,
    payouts,
    bookings,
    metrics: {
      totalAgents: agents.length,
      verifiedAgents: agents.filter((a) => a.isVerified).length,
      unverifiedAgents: agents.filter((a) => !a.isVerified).length,
      activeAgents: agents.filter((a) => a.isActive).length,
      totalBookings: bookings.length,
      paidBookings: paidList.length,
      pendingPaymentCount: waitingPaymentList.length,
      totalGmv: paidList.reduce((acc, b) => acc + b.totalAmount, 0),
      totalPlatformFee: paidList.reduce((acc, b) => acc + b.platformFee, 0),
      totalAgentEscrow: paidList.reduce((acc, b) => acc + b.agentPayoutAmount, 0),
      pendingPayoutCount: pendingPayouts.length,
      pendingPayoutAmount: pendingPayouts.reduce((acc, p) => acc + p.amount, 0),
    },
    platformConfig: {
      platformFeePercent: platformSettings.platformFeePercent,
      bookingTtlMinutes: platformSettings.bookingTtlMinutes,
      paymentProvider: platformSettings.paymentMode,
      notificationProvider: process.env.NOTIFICATION_PROVIDER || "mock",
      pdpEncryptionEnabled: true,
    },
    platformSettings,
    infrastructure: getInfrastructureStatus(),
    syncedAt: new Date().toISOString(),
  };
}
