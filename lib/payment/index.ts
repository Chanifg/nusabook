import type { PaymentGateway } from "./types";
import { MockPaymentProvider } from "./mock-provider";
import { ManualTransferProvider } from "./manual-transfer";
import { TripayPaymentProvider } from "./providers/tripay-provider";

export function getPaymentGateway(provider?: string): PaymentGateway {
  const defaultProvider =
    process.env.NODE_ENV === "production" ? "tripay" : "mock";
  const selectedProvider = provider || process.env.PAYMENT_PROVIDER || defaultProvider;

  if (
    process.env.NODE_ENV === "production" &&
    selectedProvider.toLowerCase() === "mock"
  ) {
    throw new Error(
      "PAYMENT_PROVIDER=mock tidak diizinkan di mode production. Konfigurasikan tripay atau manual_transfer."
    );
  }

  switch (selectedProvider.toLowerCase()) {
    case "tripay":
      return new TripayPaymentProvider();
    case "manual_transfer":
      return new ManualTransferProvider();
    case "mock":
    default:
      return new MockPaymentProvider();
  }
}

export * from "./types";
export { TripayPaymentProvider } from "./providers/tripay-provider";
