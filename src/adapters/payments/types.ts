/**
 * Contrato dos provedores de pagamento. O provedor real (Asaas, Efí...) ainda
 * não foi escolhido (pendência em docs/DECISIONS.md): hoje só existe o simulador.
 * Trocar de provedor = escrever outro adaptador com esta interface.
 */
export type PaymentMethod = "pix" | "card" | "boleto";
export type ProviderPaymentStatus = "pending" | "paid" | "overdue" | "failed" | "cancelled" | "refunded";

export interface ChargeRequest {
  /** Id do pagamento na plataforma (vai como referência externa). */
  paymentId: string;
  amountCents: number;
  method: PaymentMethod;
  description: string;
  dueDate: string; // AAAA-MM-DD
  customer: { name: string; email: string };
}

export interface ChargeResult {
  providerRef: string;
  /** Código PIX copia e cola. */
  pixCode?: string;
  /** Página de pagamento (cartão ou boleto). Caminho interno ou https. */
  checkoutUrl?: string;
}

/** Evento normalizado recebido do provedor. */
export interface PaymentEvent {
  eventId: string;
  providerRef: string;
  status: ProviderPaymentStatus;
  raw: unknown;
}

export interface PaymentProvider {
  readonly id: string;
  readonly label: string;
  /** true = nenhum dinheiro real circula. */
  readonly sandbox: boolean;
  readonly methods: readonly PaymentMethod[];
  createCharge(req: ChargeRequest): Promise<ChargeResult>;
  refund(providerRef: string): Promise<void>;
  /** Valida a autenticidade e normaliza o webhook; null quando inválido ou irrelevante. */
  parseWebhook(headers: Headers, body: string): Promise<PaymentEvent | null>;
}
