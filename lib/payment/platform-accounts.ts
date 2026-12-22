export interface PlatformBankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export interface PlatformQrisAccount {
  merchantName: string;
  nmid: string;
  imageUrl: string;
}

export interface PlatformPaymentAccounts {
  qris: PlatformQrisAccount;
  banks: PlatformBankAccount[];
  verificationSlaText: string;
}

export function generateUniqueCode(): number {
  return Math.floor(101 + Math.random() * 899);
}

export function calculatePayableAmount(
  totalAmount: number,
  uniqueCode: number
): number {
  const safeTotal = Math.max(0, Math.round(Number(totalAmount) || 0));
  const safeCode = Math.max(0, Math.round(Number(uniqueCode) || 0));
  return safeTotal + safeCode;
}

export function getPlatformPaymentAccounts(): PlatformPaymentAccounts {
  const primaryBank: PlatformBankAccount = {
    id: "bank-primary",
    bankName: process.env.NEXT_PUBLIC_PLATFORM_BANK_NAME || "BCA",
    accountNumber:
      process.env.NEXT_PUBLIC_PLATFORM_BANK_ACCOUNT || "8820192831",
    accountName:
      process.env.NEXT_PUBLIC_PLATFORM_BANK_HOLDER || "PT Nusabook Indonesia",
  };

  const secondaryAccount = process.env.NEXT_PUBLIC_PLATFORM_BANK2_ACCOUNT;
  const banks: PlatformBankAccount[] = [primaryBank];
  if (secondaryAccount) {
    banks.push({
      id: "bank-secondary",
      bankName: process.env.NEXT_PUBLIC_PLATFORM_BANK2_NAME || "Mandiri",
      accountNumber: secondaryAccount,
      accountName:
        process.env.NEXT_PUBLIC_PLATFORM_BANK2_HOLDER ||
        primaryBank.accountName,
    });
  }

  return {
    qris: {
      merchantName:
        process.env.NEXT_PUBLIC_PLATFORM_QRIS_MERCHANT || "Nusabook Indonesia",
      nmid:
        process.env.NEXT_PUBLIC_PLATFORM_QRIS_NMID || "ID1026000012345",
      imageUrl:
        process.env.NEXT_PUBLIC_PLATFORM_QRIS_IMAGE_URL ||
        "https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=NUSABOOK-QRIS-PLATFORM",
    },
    banks,
    verificationSlaText:
      "Bukti transfer diverifikasi admin dalam 5-15 menit pada jam operasional 08.00-21.00 WIB.",
  };
}
