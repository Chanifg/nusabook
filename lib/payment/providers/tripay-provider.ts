import crypto from "node:crypto";
import type {
  PaymentGateway,
  CreateInvoiceParams,
  InvoiceResult,
  CallbackVerificationResult,
} from "../types";

const QRIS_MAX_AMOUNT = 10_000_000;

function normalizeTripayChannel(rawMethod?: string): string {
  const norm = (rawMethod || "QRIS").trim().toUpperCase();
  const map: Record<string, string> = {
    QRIS: "QRIS",
    QRIS_SIMULATOR: "QRIS",
    BCA_VA: "BCAVA",
    BCAVA: "BCAVA",
    VA: "BCAVA",
    MANDIRI_VA: "MANDIRIVA",
    MANDIRIVA: "MANDIRIVA",
    BNI_VA: "BNIVA",
    BNIVA: "BNIVA",
    BRI_VA: "BRIVA",
    BRIVA: "BRIVA",
  };
  return map[norm] || "QRIS";
}

function timingSafeHexEqual(provided: string, expected: string): boolean {
  const normA = provided.trim().toLowerCase();
  const normB = expected.trim().toLowerCase();
  if (!normA || !normB || normA.length !== normB.length) {
    return false;
  }
  const bufA = Buffer.from(normA, "utf8");
  const bufB = Buffer.from(normB, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export class TripayPaymentProvider implements PaymentGateway {
  name = "tripay";
  private apiKey: string;
  private privateKey: string;
  private merchantCode: string;
  private hasLiveCredentials: boolean;

  constructor(options?: { apiKey?: string; privateKey?: string; merchantCode?: string }) {
    const rawApiKey = options?.apiKey ?? process.env.TRIPAY_API_KEY ?? "";
    const rawPrivateKey = options?.privateKey ?? process.env.TRIPAY_PRIVATE_KEY ?? "";
    const rawMerchantCode = options?.merchantCode ?? process.env.TRIPAY_MERCHANT_CODE ?? "";

    const isProd = process.env.NODE_ENV === "production";
    this.hasLiveCredentials = Boolean(
      rawApiKey &&
        rawPrivateKey &&
        rawMerchantCode &&
        !rawApiKey.startsWith("demo_") &&
        !rawPrivateKey.startsWith("demo_")
    );

    if (isProd && !this.hasLiveCredentials && !options?.privateKey) {
      this.apiKey = "";
      this.privateKey = "";
      this.merchantCode = "";
      return;
    }

    this.apiKey = rawApiKey || "demo_tripay_api_key";
    this.privateKey = rawPrivateKey || "demo_tripay_private_key";
    this.merchantCode = rawMerchantCode || "T12345";
  }

  async createInvoice(params: CreateInvoiceParams): Promise<InvoiceResult> {
    const channel = normalizeTripayChannel(params.paymentMethod);
    const amount = Math.round(Number(params.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Nominal tagihan Tripay tidak valid.");
    }
    if (channel === "QRIS" && amount > QRIS_MAX_AMOUNT) {
      throw new Error(
        `Nominal Rp ${amount.toLocaleString("id-ID")} melebihi batas maksimal QRIS (Rp ${QRIS_MAX_AMOUNT.toLocaleString("id-ID")}).`
      );
    }

    if (process.env.NODE_ENV === "production" && !this.hasLiveCredentials) {
      throw new Error(
        "Kredensial Tripay production belum dikonfigurasi (TRIPAY_API_KEY, TRIPAY_PRIVATE_KEY, TRIPAY_MERCHANT_CODE)."
      );
    }

    const expiryMinutes = params.expiryMinutes || 20;

    if (this.hasLiveCredentials) {
      const baseUrl =
        process.env.TRIPAY_ENV === "production"
          ? "https://tripay.co.id/api"
          : "https://tripay.co.id/api-sandbox";
      const expiredTime = Math.floor(Date.now() / 1000) + expiryMinutes * 60;
      const signature = crypto
        .createHmac("sha256", this.privateKey)
        .update(`${this.merchantCode}${params.bookingCode}${amount}`)
        .digest("hex");

      const response = await fetch(`${baseUrl}/transaction/create`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(12_000),
        body: JSON.stringify({
          method: channel,
          merchant_ref: params.bookingCode,
          amount,
          customer_name: params.customerName,
          customer_email: params.customerEmail,
          customer_phone: params.customerPhone,
          order_items: [
            {
              name: params.tripTitle.slice(0, 100),
              price: amount,
              quantity: 1,
            },
          ],
          expired_time: expiredTime,
          signature,
        }),
      });

      const json = await response.json().catch(() => null);
      if (!response.ok || !json?.success || !json?.data) {
        const message = json?.message || `Tripay API HTTP ${response.status}`;
        throw new Error(`Gagal membuat transaksi ${channel} Tripay: ${message}`);
      }

      const data = json.data;
      const steps: string[] = Array.isArray(data.instructions?.[0]?.steps)
        ? data.instructions[0].steps.map((s: string) => s.replace(/<[^>]+>/g, ""))
        : channel === "QRIS"
          ? [
              "Buka aplikasi e-Wallet atau m-Banking Anda.",
              "Scan kode QRIS yang tersedia pada layar.",
              `Periksa nominal tagihan (${amount}) lalu konfirmasi pembayaran.`,
              "Sistem akan memproses konfirmasi tiket secara otomatis.",
            ]
          : [
              `Buka aplikasi mobile banking atau ATM bank tujuan (${channel}).`,
              `Masukkan nomor Virtual Account: ${data.pay_code || "-"}.`,
              `Pastikan nominal tagihan (${amount}) sesuai lalu konfirmasi pembayaran.`,
            ];

      return {
        invoiceId: data.reference,
        bookingCode: data.merchant_ref || params.bookingCode,
        paymentUrl: data.checkout_url,
        qrCodeUrl: data.qr_url || undefined,
        virtualAccountNumber: data.pay_code || undefined,
        paymentMethod: data.payment_method || channel,
        amount: Number(data.amount || amount),
        expiresAt: data.expired_time
          ? new Date(Number(data.expired_time) * 1000).toISOString()
          : new Date(expiredTime * 1000).toISOString(),
        instructions: steps,
      };
    }

    const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000).toISOString();
    const invoiceId = `TP-${Date.now()}-${params.bookingCode}`;

    return {
      invoiceId,
      bookingCode: params.bookingCode,
      paymentUrl: `https://tripay.co.id/checkout/${invoiceId}`,
      qrCodeUrl:
        channel === "QRIS"
          ? `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(params.bookingCode)}`
          : undefined,
      virtualAccountNumber: channel !== "QRIS" ? `88019${Date.now().toString().slice(-8)}` : undefined,
      paymentMethod: channel,
      amount,
      expiresAt,
      instructions:
        channel === "QRIS"
          ? [
              "Buka aplikasi e-Wallet atau m-Banking Anda.",
              "Scan kode QRIS yang tersedia pada layar.",
              `Periksa nominal tagihan (${amount}) lalu konfirmasi pembayaran.`,
              "Sistem akan memproses konfirmasi tiket secara otomatis dalam 5-10 detik.",
            ]
          : [
              `Lakukan transfer Virtual Account melalui saluran ${channel}.`,
              `Periksa nominal tagihan (${amount}) lalu konfirmasi pembayaran.`,
            ],
    };
  }

  async verifyCallback(
    payload: any,
    headers?: Record<string, string>,
    rawBody?: string
  ): Promise<CallbackVerificationResult> {
    if (
      process.env.NODE_ENV === "production" &&
      (!this.privateKey || this.privateKey.startsWith("demo_"))
    ) {
      return {
        isValid: false,
        bookingCode: "",
        status: "FAILED",
        transactionId: "",
        paidAmount: 0,
      };
    }

    const callbackEvent =
      headers?.["x-callback-event"] || headers?.["X-Callback-Event"] || "";
    if (callbackEvent && callbackEvent !== "payment_status") {
      return {
        isValid: false,
        bookingCode: "",
        status: "FAILED",
        transactionId: "",
        paidAmount: 0,
      };
    }

    const rawSignature =
      headers?.["x-callback-signature"] || headers?.["X-Callback-Signature"] || "";

    const rawString =
      typeof rawBody === "string"
        ? rawBody
        : typeof payload === "string"
          ? payload
          : JSON.stringify(payload);

    let parsedPayload: any = {};
    try {
      parsedPayload = typeof payload === "string" ? JSON.parse(payload) : payload;
    } catch {
      parsedPayload = {};
    }

    const expectedSignature = crypto
      .createHmac("sha256", this.privateKey)
      .update(rawString)
      .digest("hex");

    const isValid = timingSafeHexEqual(rawSignature, expectedSignature);

    const statusMap: Record<string, "PAID" | "EXPIRED" | "FAILED"> = {
      PAID: "PAID",
      SETTLEMENT: "PAID",
      SUCCESS: "PAID",
      EXPIRED: "EXPIRED",
      CANCELLED: "EXPIRED",
      FAILED: "FAILED",
    };

    const statusKey = (parsedPayload?.status || "").toUpperCase();
    const status = statusMap[statusKey] || "FAILED";

    return {
      isValid,
      bookingCode: parsedPayload?.bookingCode || parsedPayload?.merchant_ref || "",
      status,
      transactionId:
        parsedPayload?.transactionId || parsedPayload?.reference || `TRX-${Date.now()}`,
      paidAmount: Number(parsedPayload?.total_amount ?? parsedPayload?.amount ?? 0),
    };
  }
}
