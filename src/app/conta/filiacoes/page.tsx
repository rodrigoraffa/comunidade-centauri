import type { Metadata } from "next";
import Link from "next/link";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import {
  AFFILIATION_STATUS_LABELS,
  formatBRL,
  METHOD_LABELS,
  MODALITY_LABELS,
  myAffiliations,
  PAYMENT_STATUS_LABELS,
} from "@/modules/affiliations";
import { autoRenewAction } from "@/app/filiacao/actions";

export const metadata: Metadata = { title: "Minhas filiações", robots: { index: false } };

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "medium" });

export default async function MyAffiliationsPage() {
  const actor = await requireUser("/conta/filiacoes");
  const holders = await myAffiliations(getDb(), actor);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/conta" className="link text-sm">
            ← Minha conta
          </Link>
          <h1 className="mt-1 text-2xl font-bold">Filiações e pagamentos</h1>
        </div>
        <Link href="/filiacao" className="btn-primary">
          Ver planos
        </Link>
      </div>

      {holders.map((h) => {
        const pendingPayment = h.payments.find((p) => p.status === "pending" || p.status === "overdue");
        return (
          <section key={h.holder} className="card space-y-3" aria-labelledby={`h-${h.holder}`}>
            <h2 id={`h-${h.holder}`} className="text-lg font-semibold">
              {h.holder === "self" ? "Minha filiação individual" : h.label}
              <span className="ml-2 text-sm font-normal text-slate-600">{MODALITY_LABELS[h.modality]}</span>
            </h2>
            {h.current ? (
              <div className="space-y-2">
                <p>
                  <strong>Ativa</strong> ({h.current.plan.name}) até {fmt(h.current.aff.endsAt!)}
                  {h.daysLeft !== null && h.daysLeft <= 30 ? (
                    <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-sm text-amber-900">
                      vence em {h.daysLeft} {h.daysLeft === 1 ? "dia" : "dias"}
                    </span>
                  ) : null}
                </p>
                {h.upcoming ? (
                  <p className="text-sm">Renovação já paga: começa em {fmt(h.upcoming.aff.startsAt!)}.</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    <span>Renovação automática: {h.current.aff.autoRenew ? "ligada" : "desligada"}</span>
                    <InlineAction
                      action={autoRenewAction}
                      fields={{ affiliationId: h.current.aff.id, on: h.current.aff.autoRenew ? "false" : "true" }}
                      label={h.current.aff.autoRenew ? "Desligar" : "Ligar"}
                    />
                    <Link href={`/filiacao/contratar/${h.current.plan.id}`} className="link">
                      Renovar agora
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-slate-700">
                Sem filiação ativa.{" "}
                <Link href="/filiacao" className="link">
                  Conheça os planos
                </Link>
                .
              </p>
            )}
            {pendingPayment ? (
              <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                Pagamento {PAYMENT_STATUS_LABELS[pendingPayment.status].toLowerCase()} de{" "}
                {formatBRL(pendingPayment.amountCents)}.{" "}
                <Link href={`/filiacao/pagamento/${pendingPayment.id}`} className="link">
                  Ver pagamento
                </Link>
              </p>
            ) : null}
            {h.payments.length > 0 ? (
              <details>
                <summary className="cursor-pointer text-sm underline underline-offset-2">
                  Histórico de pagamentos ({h.payments.length})
                </summary>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="py-1 pr-3">Data</th>
                        <th className="py-1 pr-3">Valor</th>
                        <th className="py-1 pr-3">Forma</th>
                        <th className="py-1 pr-3">Situação</th>
                        <th className="py-1">Comprovante</th>
                      </tr>
                    </thead>
                    <tbody>
                      {h.payments.map((p) => (
                        <tr key={p.id} className="border-b last:border-0">
                          <td className="py-1 pr-3">{fmt(p.createdAt)}</td>
                          <td className="py-1 pr-3">{formatBRL(p.amountCents)}</td>
                          <td className="py-1 pr-3">{METHOD_LABELS[p.method]}</td>
                          <td className="py-1 pr-3">
                            <Link href={`/filiacao/pagamento/${p.id}`} className="link">
                              {PAYMENT_STATUS_LABELS[p.status]}
                            </Link>
                          </td>
                          <td className="py-1">
                            {p.receiptNumber ? (
                              <Link href={`/filiacao/recibo/${p.id}`} className="link">
                                {p.receiptNumber}
                              </Link>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            ) : null}
            {h.periods.some((r) => r.aff.status === "expired" || r.aff.status === "cancelled") ? (
              <p className="text-sm text-slate-600">
                Períodos anteriores:{" "}
                {h.periods
                  .filter((r) => r.aff.status === "expired" || r.aff.status === "cancelled")
                  .map((r) => `${r.plan.name} (${AFFILIATION_STATUS_LABELS[r.aff.status].toLowerCase()})`)
                  .join(", ")}
              </p>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
