import { SimulatedPaymentProvider } from "./simulated";
import type { PaymentProvider } from "./types";

export type { ChargeRequest, ChargeResult, PaymentEvent, PaymentMethod, PaymentProvider } from "./types";
export { SimulatedPaymentProvider } from "./simulated";

/**
 * Provedor configurado em PAYMENTS_PROVIDER. Sem a variável, a contratação
 * fica desligada (a página de planos mostra só as informações).
 *
 * O simulador nunca vale em produção (D-039): nele a própria pessoa confirma o
 * pagamento, o que daria filiação ativa sem pagar. `deployEnv` é o VERCEL_ENV.
 */
export function paymentProviderFor(id: string | undefined, deployEnv?: string): PaymentProvider | null {
  if (id === "simulated") return deployEnv === "production" ? null : new SimulatedPaymentProvider();
  return null;
}
