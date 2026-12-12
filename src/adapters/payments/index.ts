import type { PaymentProvider } from "./types";

export type { ChargeRequest, ChargeResult, PaymentEvent, PaymentMethod, PaymentProvider } from "./types";
export { SimulatedPaymentProvider } from "./simulated";

/**
 * Provedor de pagamento do site. Desde a regra comercial de 12/12/2026 (D-042),
 * toda assinatura paga é individual e feita só pelo Instagram: o site não cobra
 * nada e o simulador não vale em nenhum ambiente (nem em prévias). Um provedor
 * real só entra com autorização específica do Rodrigo.
 *
 * `SimulatedPaymentProvider` continua exportado apenas para os testes de
 * integração das regras de filiação já existentes.
 */
export function paymentProviderFor(): PaymentProvider | null {
  return null;
}
