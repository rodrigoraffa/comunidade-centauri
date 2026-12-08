import { randomUUID } from "node:crypto";
import type { ChargeRequest, ChargeResult, PaymentEvent, PaymentProvider } from "./types";

/**
 * Simulador de pagamentos (D-022). Não fala com nenhum serviço externo e não
 * movimenta dinheiro: a confirmação acontece pela tela de simulação, que só
 * existe quando PAYMENTS_PROVIDER=simulated.
 */
export class SimulatedPaymentProvider implements PaymentProvider {
  readonly id = "simulated";
  readonly label = "Simulador (ambiente de testes)";
  readonly sandbox = true;
  readonly methods = ["pix", "card", "boleto"] as const;

  async createCharge(req: ChargeRequest): Promise<ChargeResult> {
    const providerRef = `sim_${randomUUID()}`;
    const checkoutUrl = `/filiacao/pagamento/${req.paymentId}`;
    if (req.method === "pix") {
      // Texto claramente falso: não é um código PIX válido em nenhum banco.
      return { providerRef, pixCode: `PIX-SIMULADO-${providerRef.slice(4, 12).toUpperCase()}`, checkoutUrl };
    }
    return { providerRef, checkoutUrl };
  }

  async refund(): Promise<void> {}

  async parseWebhook(_headers: Headers, body: string): Promise<PaymentEvent | null> {
    void _headers;
    try {
      const data = JSON.parse(body) as { providerRef?: string; status?: string };
      if (!data.providerRef?.startsWith("sim_")) return null;
      if (data.status !== "paid" && data.status !== "failed") return null;
      return { eventId: `sim_evt_${randomUUID()}`, providerRef: data.providerRef, status: data.status, raw: data };
    } catch {
      return null;
    }
  }
}
