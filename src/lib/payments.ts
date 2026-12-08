import "server-only";
import { paymentProviderFor } from "@/adapters/payments";
import { serverEnv } from "@/lib/env";

/** Provedor de pagamento configurado (ou null: contratação desligada). */
export function getPaymentProvider() {
  return paymentProviderFor(serverEnv().PAYMENTS_PROVIDER);
}
