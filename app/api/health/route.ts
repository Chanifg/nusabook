import { NextResponse } from "next/server";
import { getPaymentGateway } from "@/lib/payment";
import { getNotificationProvider } from "@/lib/notifications";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasServiceRoleKey } from "@/lib/supabase/admin";
import { getJakartaTodayDateString } from "@/lib/payment/pricing";
import { isCustomCsWhatsappConfigured } from "@/lib/config/site";

export async function GET() {
  const isProd = process.env.NODE_ENV === "production";

  let paymentProviderName = "unconfigured";
  let paymentReady = false;
  let paymentError: string | null = null;

  try {
    const payment = getPaymentGateway();
    paymentProviderName = payment.name;
    if (payment.name === "tripay") {
      const hasTripayKeys = Boolean(
        process.env.TRIPAY_API_KEY &&
          process.env.TRIPAY_PRIVATE_KEY &&
          process.env.TRIPAY_MERCHANT_CODE &&
          !process.env.TRIPAY_API_KEY.startsWith("demo_")
      );
      paymentReady = isProd ? hasTripayKeys : true;
      if (!hasTripayKeys && isProd) {
        paymentError = "Kredensial Tripay production belum lengkap.";
      }
    } else {
      paymentReady = isProd ? payment.name !== "mock" : true;
    }
  } catch (err: any) {
    paymentError = err?.message || "Payment provider invalid";
  }

  const notification = getNotificationProvider();
  const serviceRoleReady = hasServiceRoleKey();
  const pdpKeyReady = Boolean(
    process.env.PDP_ENCRYPTION_KEY && process.env.PDP_ENCRYPTION_KEY.length >= 16
  );
  const cronSecretReady = Boolean(process.env.CRON_SECRET);
  const csWhatsappReady = isCustomCsWhatsappConfigured();

  let databaseReachable = false;
  let openFutureSchedulesCount = 0;

  try {
    const supabase = serviceRoleReady ? createAdminClient() : await createClient();
    const today = getJakartaTodayDateString();
    const { data, error } = await (supabase.from("trip_schedules") as any)
      .select("id")
      .eq("status", "OPEN")
      .gte("departure_date", today)
      .limit(20);

    if (!error) {
      databaseReachable = true;
      openFutureSchedulesCount = Array.isArray(data) ? data.length : 0;
    }
  } catch {
    databaseReachable = false;
  }

  const isHealthy = isProd
    ? paymentReady && serviceRoleReady && pdpKeyReady && cronSecretReady && databaseReachable
    : paymentReady && databaseReachable;

  return NextResponse.json(
    {
      status: isHealthy ? "ok" : isProd ? "degraded" : "ok",
      app: "Nusabook Platform",
      environment: process.env.NODE_ENV || "development",
      timestamp: new Date().toISOString(),
      paymentProvider: paymentProviderName,
      notificationProvider: notification.name,
      checks: {
        paymentReady,
        paymentError,
        serviceRoleConfigured: serviceRoleReady,
        pdpEncryptionConfigured: pdpKeyReady,
        cronSecretConfigured: cronSecretReady,
        csWhatsappCustomized: csWhatsappReady,
        databaseReachable,
        openFutureSchedulesCount,
      },
    },
    { status: isProd && !isHealthy ? 503 : 200 }
  );
}
