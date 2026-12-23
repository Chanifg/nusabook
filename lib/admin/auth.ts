import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { hasServiceRoleKey } from "@/lib/supabase/admin";
import { isSuperAdminRole } from "@/lib/auth/guards";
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

  const db = createAdminServiceClient() || supabase;
  const { data: profile } = (await db
    .from("profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .maybeSingle()) as any;

  if (!isSuperAdminRole(profile?.role)) {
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
  ownerId: string;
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
  tripTitle: string;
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

export interface AdminUserRecord {
  id: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  role: string;
  verificationStatus: "PENDING" | "VERIFIED" | "REJECTED";
  verificationNotes: string | null;
  verifiedAt: string | null;
  bookingCount: number;
  agentName: string | null;
  createdAt: string;
}

export interface AdminActivityLogRecord {
  id: string;
  userId: string | null;
  userName: string;
  userEmail: string;
  action: string;
  description: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AdminDashboardPayload {
  currentUserId?: string;
  agents: AdminAgentRecord[];
  payouts: AdminPayoutRecord[];
  bookings: AdminBookingRecord[];
  users: AdminUserRecord[];
  activityLogs: AdminActivityLogRecord[];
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
    pendingUserVerificationCount: number;
    waitingVerificationCount: number;
  };
  platformConfig: {
    platformFeePercent: number;
    bookingTtlMinutes: number;
    paymentProvider: string;
    notificationProvider: string;
    pdpEncryptionEnabled: boolean;
  };
  diagnostics?: {
    warnings: string[];
  };
  platformSettings: PlatformSettings;
  infrastructure: InfrastructureStatus;
  syncedAt: string;
}

export async function loadAdminDashboardData(
  currentUserId?: string
): Promise<AdminDashboardPayload> {
  const serviceClient = createAdminServiceClient();
  const db = serviceClient || (await createClient());
  const warnings: string[] = [];

  const [
    agentsRes,
    packagesRes,
    initialBookingsRes,
    payoutsRes,
    initialProfilesRes,
    logsRes,
    platformSettings,
  ] = await Promise.all([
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
        "id, booking_code, agent_id, customer_id, customer_name, customer_email, total_pax, total_amount, platform_fee, agent_payout_amount, payment_status, payment_method, payment_proof_url, payment_proof_uploaded_at, payment_rejection_reason, is_manual_entry, created_at, trip_schedules(tour_packages(title))"
      )
      .order("created_at", { ascending: false })
      .limit(200),
    db
      .from("agent_payouts")
      .select(
        "id, agent_id, amount, bank_destination_name, bank_destination_account, bank_destination_holder, status, requested_at, processed_at"
      )
      .order("requested_at", { ascending: false })
      .limit(100),
    (db.from("profiles") as any)
      .select("id, full_name, phone_number, role, verification_status, verification_notes, verified_at, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    (db.from("user_activity_logs") as any)
      .select("id, user_id, user_email, action, description, metadata, created_at")
      .order("created_at", { ascending: false })
      .limit(150),
    getPlatformSettings(),
  ]);

  let rawBookings = (initialBookingsRes.data || []) as any[];
  if (initialBookingsRes.error) {
    warnings.push(
      `Kolom bukti bayar pada tabel bookings belum termigrasi (${initialBookingsRes.error.message}). Jalankan SQL migrasi QRIS Statis di Supabase SQL Editor.`
    );
    const fallbackBookingsRes = await db
      .from("bookings")
      .select(
        "id, booking_code, agent_id, customer_id, customer_name, customer_email, total_pax, total_amount, platform_fee, agent_payout_amount, payment_status, payment_method, is_manual_entry, created_at, trip_schedules(tour_packages(title))"
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (!fallbackBookingsRes.error && Array.isArray(fallbackBookingsRes.data)) {
      rawBookings = fallbackBookingsRes.data;
    }
  }

  let rawProfiles = (initialProfilesRes?.data || []) as any[];
  if (initialProfilesRes?.error) {
    warnings.push(
      `Kolom verifikasi pada tabel profiles belum termigrasi sepenuhnya (${initialProfilesRes.error.message}). Jalankan SQL migrasi Super Admin di Supabase SQL Editor.`
    );
    const fallbackProfilesRes = await (db.from("profiles") as any)
      .select("id, full_name, phone_number, role, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (!fallbackProfilesRes.error && Array.isArray(fallbackProfilesRes.data)) {
      rawProfiles = fallbackProfilesRes.data;
    }
  }

  if (logsRes?.error) {
    warnings.push(
      `Tabel user_activity_logs belum terbaca (${logsRes.error.message}). Pastikan migrasi SQL Super Admin sudah dijalankan.`
    );
  }
  if (!serviceClient) {
    warnings.push(
      "SUPABASE_SERVICE_ROLE_KEY belum diset di server; pembacaan lintas akun mengandalkan RLS PostgreSQL."
    );
  }

  const rawAgents = (agentsRes.data || []) as any[];
  const rawPackages = (packagesRes.data || []) as any[];
  const rawPayouts = (payoutsRes.data || []) as any[];
  const rawLogs = (logsRes?.data || []) as any[];

  const authEmailById = new Map<string, string>();
  if (serviceClient) {
    try {
      const { data: listed } = await serviceClient.auth.admin.listUsers({
        page: 1,
        perPage: 200,
      });
      for (const u of listed?.users || []) {
        if (u.id && u.email) authEmailById.set(u.id, u.email);
      }
    } catch {
      // Optional auth email lookup
    }
  }

  const agentNameMap = new Map<string, string>();
  const agentByOwnerMap = new Map<string, string>();
  const packageCountByAgent = new Map<string, number>();
  const bookingStatsByAgent = new Map<string, { count: number; gmv: number }>();
  const bookingCountByCustomer = new Map<string, number>();
  const bookingEmailByCustomer = new Map<string, string>();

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
    if (b.customer_id) {
      bookingCountByCustomer.set(
        b.customer_id,
        (bookingCountByCustomer.get(b.customer_id) || 0) + 1
      );
      if (b.customer_email && !bookingEmailByCustomer.has(b.customer_id)) {
        bookingEmailByCustomer.set(b.customer_id, b.customer_email);
      }
    }
  }

  const agents: AdminAgentRecord[] = rawAgents.map((a) => {
    agentNameMap.set(a.id, a.business_name);
    if (a.owner_id) agentByOwnerMap.set(a.owner_id, a.business_name);
    const profileObj = Array.isArray(a.profiles) ? a.profiles[0] : a.profiles;
    const stats = bookingStatsByAgent.get(a.id) || { count: 0, gmv: 0 };
    return {
      id: a.id,
      ownerId: a.owner_id || "",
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
      bankName: p.bank_destination_name || p.bank_name || "-",
      bankAccountNumber: p.bank_destination_account || p.bank_account_number || "-",
      bankAccountName: p.bank_destination_holder || p.bank_account_name || "-",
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
      tripTitle: b.trip_schedules?.tour_packages?.title || "Paket Wisata Nusabook",
      customerName: b.customer_name,
      customerEmail: b.customer_email,
      paxCount: Number(b.total_pax || b.pax_count || 0),
      totalAmount,
      uniqueCode,
      payableAmount: Number(b.payable_amount || totalAmount + uniqueCode),
      platformFee: Number(b.platform_fee || 0),
      agentPayoutAmount: Number(b.agent_payout_amount || 0),
      paymentStatus: b.payment_status,
      paymentMethod: b.payment_method || "QRIS",
      paymentProofUrl: b.payment_proof_url || null,
      paymentProofUploadedAt: b.payment_proof_uploaded_at || null,
      paymentRejectionReason: b.payment_rejection_reason || null,
      isManualEntry: Boolean(b.is_manual_entry),
      createdAt: b.created_at,
    };
  });

  const profileNameMap = new Map<string, string>();
  const logEmailByUserId = new Map<string, string>();
  for (const l of rawLogs) {
    if (l.user_id && l.user_email && !logEmailByUserId.has(l.user_id)) {
      logEmailByUserId.set(l.user_id, l.user_email);
    }
  }

  const users: AdminUserRecord[] = rawProfiles.map((u) => {
    profileNameMap.set(u.id, u.full_name);
    const resolvedEmail =
      authEmailById.get(u.id) ||
      bookingEmailByCustomer.get(u.id) ||
      logEmailByUserId.get(u.id) ||
      "-";
    return {
      id: u.id,
      fullName: u.full_name || "Pengguna Nusabook",
      email: resolvedEmail,
      phoneNumber: u.phone_number || "-",
      role: u.role || "customer",
      verificationStatus:
        u.verification_status === "VERIFIED" || u.verification_status === "REJECTED"
          ? u.verification_status
          : "PENDING",
      verificationNotes: u.verification_notes || null,
      verifiedAt: u.verified_at || null,
      bookingCount: bookingCountByCustomer.get(u.id) || 0,
      agentName: agentByOwnerMap.get(u.id) || null,
      createdAt: u.created_at,
    };
  });

  const activityLogs: AdminActivityLogRecord[] = rawLogs.map((l) => ({
    id: l.id,
    userId: l.user_id || null,
    userName: (l.user_id && profileNameMap.get(l.user_id)) || l.user_email || "Sistem / Tamu",
    userEmail: l.user_email || (l.user_id && authEmailById.get(l.user_id)) || "-",
    action: l.action,
    description: l.description,
    metadata: l.metadata && typeof l.metadata === "object" ? l.metadata : {},
    createdAt: l.created_at,
  }));

  const paidList = bookings.filter((b) => b.paymentStatus === "PAID");
  const waitingPaymentList = bookings.filter(
    (b) => b.paymentStatus === "WAITING_VERIFICATION"
  );
  const pendingPayouts = payouts.filter((p) => p.status === "REQUESTED");
  const pendingUsers = users.filter((u) => u.verificationStatus === "PENDING");

  return {
    currentUserId,
    agents,
    payouts,
    bookings,
    users,
    activityLogs,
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
      pendingUserVerificationCount: pendingUsers.length,
      waitingVerificationCount: bookings.filter(
        (b) => b.paymentStatus === "WAITING_VERIFICATION"
      ).length,
    },
    platformConfig: {
      platformFeePercent: platformSettings.platformFeePercent,
      bookingTtlMinutes: platformSettings.bookingTtlMinutes,
      paymentProvider: process.env.PAYMENT_PROVIDER || platformSettings.paymentMode || "static_qris",
      notificationProvider: process.env.NOTIFICATION_PROVIDER || "mock",
      pdpEncryptionEnabled: true,
    },
    diagnostics: {
      warnings,
    },
    platformSettings,
    infrastructure: getInfrastructureStatus(),
    syncedAt: new Date().toISOString(),
  };
}
