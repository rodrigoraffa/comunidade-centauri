import type { Metadata } from "next";
import Link from "next/link";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { getPaymentProvider } from "@/lib/payments";
import { requireAdmin } from "@/modules/accounts/session";
import {
  financeOverview,
  formatBRL,
  METHOD_LABELS,
  MODALITY_LABELS,
  PAYMENT_STATUS_LABELS,
  type Modality,
} from "@/modules/affiliations";
import { can } from "@/modules/permissions";
import { refundAction } from "./actions";

export const metadata: Metadata = { title: "Financeiro" };

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" });

export default async function FinancePage() {
  const actor = await requireAdmin("finance.view");
  const data = await financeOverview(getDb(), actor);
  const provider = getPaymentProvider();
  const canRefund = can(actor, "finance.refund");
  const modalities = Object.keys(MODALITY_LABELS) as Modality[];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Financeiro</h1>
          <p className="text-sm text-slate-700">
            Provedor: {provider ? provider.label : "nenhum (contratação desligada)"}.
            {provider?.sandbox ? " Valores simulados, sem dinheiro real." : ""}
          </p>
        </div>
        <div className="flex gap-3">
          <Link href="/admin/planos" className="btn-secondary">
            Planos
          </Link>
          <a href="/admin/financeiro/csv" className="btn-secondary" download>
            Baixar relatório (CSV)
          </a>
        </div>
      </div>

      <section aria-labelledby="modalidades">
        <h2 id="modalidades" className="sr-only">
          Por modalidade
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {modalities.map((m) => (
            <li key={m} className="card">
              <p className="text-sm text-slate-600">{MODALITY_LABELS[m]}</p>
              <p className="text-2xl font-bold">{data.activeByModality[m] ?? 0}</p>
              <p className="text-sm">ativas · receita total {formatBRL(data.revenueByModality[m] ?? 0)}</p>
            </li>
          ))}
          <li className="card">
            <p className="text-sm text-slate-600">Cursos e eventos</p>
            <p className="text-2xl font-bold">{formatBRL(data.coursesRevenue)}</p>
            <p className="text-sm">receita total de inscrições</p>
          </li>
        </ul>
      </section>

      <section className="card space-y-2" aria-labelledby="mensal">
        <h2 id="mensal" className="font-semibold">
          Receita por mês (últimos 12 meses)
        </h2>
        {data.revenueByMonth.length === 0 ? (
          <p className="text-sm text-slate-700">Nenhum pagamento ainda.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-1 pr-3">Mês</th>
                <th className="py-1 pr-3">Recebido</th>
                <th className="py-1">Reembolsado</th>
              </tr>
            </thead>
            <tbody>
              {data.revenueByMonth.map((r) => (
                <tr key={r.month} className="border-b last:border-0">
                  <td className="py-1 pr-3">{r.month}</td>
                  <td className="py-1 pr-3">{formatBRL(r.paid)}</td>
                  <td className="py-1">{formatBRL(r.refunded)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card space-y-2" aria-labelledby="abertos">
        <h2 id="abertos" className="font-semibold">
          Pagamentos em aberto e vencidos ({data.open.length})
        </h2>
        <PaymentsTable rows={data.open} />
      </section>

      <section className="card space-y-2" aria-labelledby="recentes">
        <h2 id="recentes" className="font-semibold">
          Últimos pagamentos
        </h2>
        <PaymentsTable rows={data.recent} canRefund={canRefund} />
      </section>
    </div>
  );
}

function PaymentsTable({
  rows,
  canRefund = false,
}: {
  rows: Awaited<ReturnType<typeof financeOverview>>["recent"];
  canRefund?: boolean;
}) {
  if (rows.length === 0) return <p className="text-sm text-slate-700">Nada por aqui.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b">
            <th className="py-1 pr-3">Data</th>
            <th className="py-1 pr-3">Titular</th>
            <th className="py-1 pr-3">Plano</th>
            <th className="py-1 pr-3">Valor</th>
            <th className="py-1 pr-3">Forma</th>
            <th className="py-1 pr-3">Situação</th>
            <th className="py-1">Ações</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b align-top last:border-0">
              <td className="py-1 pr-3">{fmt(r.createdAt)}</td>
              <td className="py-1 pr-3">{r.holderName}</td>
              <td className="py-1 pr-3">{r.planName}</td>
              <td className="py-1 pr-3">{formatBRL(r.amountCents)}</td>
              <td className="py-1 pr-3">{METHOD_LABELS[r.method]}</td>
              <td className="py-1 pr-3">
                {PAYMENT_STATUS_LABELS[r.status]}
                {r.status === "pending" || r.status === "overdue" ? ` (vence ${r.dueDate})` : ""}
              </td>
              <td className="py-1">
                {canRefund && r.status === "paid" ? (
                  <InlineAction action={refundAction} fields={{ paymentId: r.id }} label="Reembolsar" variant="danger">
                    <label className="sr-only" htmlFor={`reason-${r.id}`}>
                      Motivo do reembolso
                    </label>
                    <input
                      id={`reason-${r.id}`}
                      name="reason"
                      required
                      minLength={5}
                      placeholder="Motivo"
                      className="input w-32 py-1 text-sm"
                    />
                  </InlineAction>
                ) : r.receiptNumber ? (
                  <Link href={`/filiacao/recibo/${r.id}`} className="link">
                    {r.receiptNumber}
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
  );
}
