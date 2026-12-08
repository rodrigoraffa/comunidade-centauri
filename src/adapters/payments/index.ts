import { SimulatedPaymentProvider } from "./simulated";
import type { PaymentProvider } from "./types";

export type { ChargeRequest, ChargeResult, PaymentEvent, PaymentMethod, PaymentProvider } from "./types";
export { SimulatedPaymentProvider } from "./simulated";

/**
 * Provedor configurado em PAYMENTS_PROVIDER. Sem a variável, a contratação
 * fica desligada (a página de planos mostra só as informações).
 */
export function paymentProviderFor(id: string | undefined): PaymentProvider | null {
  if (id === "simulated") return new SimulatedPaymentProvider();
  return null;
}
