import type {
  PaymentGateway,
  CreateInvoiceParams,
  InvoiceResult,
  CallbackVerificationResult,
} from "./types";
import { getPlatformPaymentAccounts } from "./platform-accounts";

export class ManualTransferProvider implements PaymentGateway {
  name = "manual_transfer";

  async createInvoice(params: CreateInvoiceParams): Promise<InvoiceResult> {
    const expiresAt = new Date(
      Date.now() + (params.expiryMinutes || 20) * 60 * 1000
    ).toISOString();
    const accounts = getPlatformPaymentAccounts();
    const bank = params.bankDetails || {
      bankName: accounts.banks[0].bankName,
      accountNumber: accounts.banks[0].accountNumber,
      accountName: accounts.banks[0].accountName,
    };

    return {
      invoiceId: `manual-${params.bookingCode}`,
      bookingCode: params.bookingCode,
      paymentMethod: "MANUAL_BANK_TRANSFER",
      amount: params.amount,
      expiresAt,
      qrCodeUrl: accounts.qris.imageUrl,
      instructions: [
        `Transfer melalui QRIS (${accounts.qris.merchantName}) atau Bank ${bank.bankName}`,
        `Nomor Rekening: ${bank.accountNumber}`,
        `Atas Nama: ${bank.accountName}`,
        `Nominal Persis (termasuk kode unik): Rp ${params.amount.toLocaleString("id-ID")}`,
        "Unggah bukti transfer di halaman pembayaran agar pesanan segera diverifikasi oleh Super Admin.",
      ],
    };
  }

  async verifyCallback(payload: any): Promise<CallbackVerificationResult> {
    return {
      isValid: true,
      bookingCode: payload.bookingCode || "",
      status: payload.isApproved ? "PAID" : "FAILED",
      transactionId: `manual-verified-${Date.now()}`,
      paidAmount: payload.amount,
    };
  }
}
