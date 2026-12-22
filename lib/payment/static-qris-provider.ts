import type {
  PaymentGateway,
  CreateInvoiceParams,
  InvoiceResult,
  CallbackVerificationResult,
} from "./types";

export const STATIC_QRIS_MERCHANT = {
  imagePath: "/images/qris-gerai-na.jpeg",
  merchantName: "MBL760134*Gerai NA",
  nmid: "ID1024321643065",
  printedBy: "93600022",
} as const;

export class StaticQrisProvider implements PaymentGateway {
  name = "static_qris";

  async createInvoice(params: CreateInvoiceParams): Promise<InvoiceResult> {
    const expiryMinutes = params.expiryMinutes || 20;
    const expiresAt = new Date(
      Date.now() + expiryMinutes * 60 * 1000
    ).toISOString();

    return {
      invoiceId: `QRIS-${params.bookingCode}`,
      bookingCode: params.bookingCode,
      qrCodeUrl: STATIC_QRIS_MERCHANT.imagePath,
      paymentMethod: "QRIS",
      amount: params.amount,
      expiresAt,
      instructions: [
        `Scan atau simpan gambar QRIS ${STATIC_QRIS_MERCHANT.merchantName} (NMID: ${STATIC_QRIS_MERCHANT.nmid}).`,
        `Masukkan nominal persis Rp ${params.amount.toLocaleString("id-ID")} pada aplikasi e-wallet atau m-banking Anda.`,
        "Unggah screenshot bukti transfer pada formulir di bawah ini untuk diverifikasi oleh Admin.",
      ],
    };
  }

  async verifyCallback(payload: any): Promise<CallbackVerificationResult> {
    return {
      isValid: false,
      bookingCode: payload?.bookingCode || "",
      status: "FAILED",
      transactionId: "",
      paidAmount: 0,
    };
  }
}
