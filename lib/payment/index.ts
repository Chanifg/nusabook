import type { PaymentGateway } from "./types";
import { MockPaymentProvider } from "./mock-provider";
import { ManualTransferProvider } from "./manual-transfer";
import { StaticQrisProvider } from "./static-qris-provider";
import { TripayPaymentProvider } from "./providers/tripay-provider";

export function getPaymentGateway(provider?: string): PaymentGateway {
  const defaultProvider = "static_qris";
  const selectedProvider = provider || process.env.PAYMENT_PROVIDER || defaultProvider;

  if (
    process.env.NODE_ENV === "production" &&
    selectedProvider.toLowerCase() === "mock"
  ) {
    throw new Error(
      "PAYMENT_PROVIDER=mock tidak diizinkan di mode production. Konfigurasikan static_qris, tripay, atau manual_transfer."
    );
  }

  switch (selectedProvider.toLowerCase()) {
    case "static_qris":
    case "qris_static":
      return new StaticQrisProvider();
    case "tripay":
      return new TripayPaymentProvider();
    case "manual_transfer":
      return new ManualTransferProvider();
    case "mock":
      return new MockPaymentProvider();
    default:
      return new StaticQrisProvider();
  }
}

export * from "./types";
export { TripayPaymentProvider } from "./providers/tripay-provider";
export { StaticQrisProvider, STATIC_QRIS_MERCHANT } from "./static-qris-provider";
