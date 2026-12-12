import "server-only";
import { paymentProviderFor } from "@/adapters/payments";

/**
 * Provedor de pagamento (ou null: contratação desligada). Desde a D-042 o site não
 * cobra nada e PAYMENTS_PROVIDER é ignorada em todos os ambientes.
 */
export function getPaymentProvider() {
  return paymentProviderFor();
}
