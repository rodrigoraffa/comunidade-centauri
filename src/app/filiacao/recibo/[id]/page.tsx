import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { requireUser } from "@/modules/accounts/session";
import { formatBRL, getPayment, METHOD_LABELS, MODALITY_LABELS } from "@/modules/affiliations";
import { ForbiddenError } from "@/modules/permissions";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Comprovante de pagamento", robots: { index: false } };

const fmt = (d: Date) =>
  d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long", timeStyle: "short" });
const fmtDay = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long" });

/** Comprovante gerado a partir dos dados guardados (não é nota fiscal). */
export default async function ReceiptPage({ params }: PageProps<"/filiacao/recibo/[id]">) {
  const { id } = await params;
  const actor = await requireUser(`/filiacao/recibo/${id}`);
  let page;
  try {
    page = await getPayment(getDb(), actor, id);
  } catch (e) {
    if (e instanceof DomainError || e instanceof ForbiddenError) notFound();
    throw e;
  }
  const { payment: p, affiliation: a, plan, offering } = page;
  if (!p.receiptNumber || !p.paidAt) notFound();
  return (
    <article className="mx-auto max-w-2xl space-y-4 rounded-xl border border-slate-300 bg-white p-6 print:border-0">
      <header className="space-y-1">
        <p className="text-sm uppercase tracking-wide text-slate-600">Clube de Astronomia Centauri</p>
        <h1 className="text-2xl font-bold">Comprovante de pagamento {p.receiptNumber}</h1>
        {p.provider === "simulated" ? (
          <p className="font-semibold text-red-800">Pagamento simulado em ambiente de testes. Sem valor.</p>
        ) : null}
      </header>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="font-medium">Titular</dt>
        <dd>{page.holderName}</dd>
        <dt className="font-medium">Referente a</dt>
        <dd>{a && plan ? `${plan.name} (${MODALITY_LABELS[a.modality]})` : `Inscrição: ${offering?.title ?? "—"}`}</dd>
        {a?.startsAt && a.endsAt ? (
          <>
            <dt className="font-medium">Período</dt>
            <dd>
              {fmtDay(a.startsAt)} a {fmtDay(a.endsAt)}
            </dd>
          </>
        ) : null}
        <dt className="font-medium">Valor</dt>
        <dd>{formatBRL(p.amountCents)}</dd>
        <dt className="font-medium">Forma</dt>
        <dd>{METHOD_LABELS[p.method]}</dd>
        <dt className="font-medium">Pago em</dt>
        <dd>{fmt(p.paidAt)}</dd>
        {p.status === "refunded" && p.refundedAt ? (
          <>
            <dt className="font-medium">Reembolsado em</dt>
            <dd>{fmt(p.refundedAt)}</dd>
          </>
        ) : null}
      </dl>
      <p className="text-sm text-slate-600">Este comprovante não substitui nota fiscal.</p>
      <PrintButton />
    </article>
  );
}
