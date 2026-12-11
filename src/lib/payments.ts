import "server-only";
import { paymentProviderFor } from "@/adapters/payments";
import { serverEnv } from "@/lib/env";

/** Provedor de pagamento configurado (ou null: contratação desligada; simulador nunca em produção). */
export function getPaymentProvider() {
  return paymentProviderFor(serverEnv().PAYMENTS_PROVIDER, process.env.VERCEL_ENV);
}
