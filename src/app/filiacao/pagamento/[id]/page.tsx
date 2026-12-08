import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { getPaymentProvider } from "@/lib/payments";
import { requireUser } from "@/modules/accounts/session";
import {
  AFFILIATION_STATUS_LABELS,
  formatBRL,
  getPayment,
  METHOD_LABELS,
  MODALITY_LABELS,
  PAYMENT_STATUS_LABELS,
} from "@/modules/affiliations";
import { ForbiddenError } from "@/modules/permissions";
import { simulatePaymentAction } from "../../actions";

export const metadata: Metadata = { title: "Pagamento", robots: { index: false } };

const fmtDate = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long" });

export default async function PaymentPage({ params }: PageProps<"/filiacao/pagamento/[id]">) {
  const { id } = await params;
  const actor = await requireUser(`/filiacao/pagamento/${id}`);
  let page;
  try {
    page = await getPayment(getDb(), actor, id);
  } catch (e) {
    if (e instanceof DomainError || e instanceof ForbiddenError) notFound();
    throw e;
  }
  const { payment: p, affiliation: a, plan, offering } = page;
  const provider = getPaymentProvider();
  const simulator = provider?.id === "simulated" && p.provider === "simulated";
  const open = p.status === "pending" || p.status === "overdue";

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        {offering ? (
          <Link href={`/cursos/${offering.slug}`} className="link text-sm">
            ← {offering.title}
          </Link>
        ) : (
          <Link href="/conta/filiacoes" className="link text-sm">
            ← Minhas filiações
          </Link>
        )}
        <h1 className="mt-1 text-2xl font-bold">{offering ? "Pagamento da inscrição" : "Pagamento da filiação"}</h1>
      </div>

      <section className="card space-y-2" aria-labelledby="resumo">
        <h2 id="resumo" className="font-semibold">
          Resumo
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {a && plan ? (
            <>
              <dt className="font-medium">Plano</dt>
              <dd>
                {plan.name} ({MODALITY_LABELS[a.modality]})
              </dd>
            </>
          ) : (
            <>
              <dt className="font-medium">Inscrição em</dt>
              <dd>{offering?.title}</dd>
            </>
          )}
          <dt className="font-medium">Titular</dt>
          <dd>{page.holderName}</dd>
          <dt className="font-medium">Valor</dt>
          <dd>{formatBRL(p.amountCents)}</dd>
          <dt className="font-medium">Forma</dt>
          <dd>{METHOD_LABELS[p.method]}</dd>
          <dt className="font-medium">Vencimento</dt>
          <dd>{fmtDate(new Date(`${p.dueDate}T12:00:00-03:00`))}</dd>
          <dt className="font-medium">Situação do pagamento</dt>
          <dd>
            <strong>{PAYMENT_STATUS_LABELS[p.status]}</strong>
          </dd>
          {a ? (
            <>
              <dt className="font-medium">Filiação</dt>
              <dd>
                {AFFILIATION_STATUS_LABELS[a.status]}
                {a.status === "active" && a.startsAt && a.endsAt
                  ? ` de ${fmtDate(a.startsAt)} a ${fmtDate(a.endsAt)}`
                  : ""}
              </dd>
            </>
          ) : null}
        </dl>
        {p.status === "paid" ? (
          <Link href={`/filiacao/recibo/${p.id}`} className="link inline-block text-sm">
            Ver comprovante {p.receiptNumber}
          </Link>
        ) : null}
      </section>

      {open && p.method === "pix" && p.pixCode ? (
        <section className="card space-y-2" aria-labelledby="pix">
          <h2 id="pix" className="font-semibold">
            PIX copia e cola
          </h2>
          <label htmlFor="pix-code" className="sr-only">
            Código PIX
          </label>
          <input id="pix-code" readOnly value={p.pixCode} className="input font-mono text-sm" />
          <p className="text-sm text-slate-600">Copie o código e pague no aplicativo do seu banco.</p>
        </section>
      ) : null}

      {open && p.checkoutUrl?.startsWith("https://") ? (
        <a href={p.checkoutUrl} className="btn-primary inline-block" rel="noopener">
          {p.method === "boleto" ? "Abrir boleto" : "Pagar com cartão"}
        </a>
      ) : null}

      {open && simulator && page.canPay ? (
        <section className="card space-y-3 border-amber-300 bg-amber-50" aria-labelledby="simulador">
          <h2 id="simulador" className="font-semibold">
            Simulador de pagamento (ambiente de testes)
          </h2>
          <p className="text-sm">Nenhum valor é cobrado. Escolha o resultado para testar o fluxo.</p>
          <div className="flex flex-wrap gap-3">
            <InlineAction
              action={simulatePaymentAction}
              fields={{ paymentId: p.id, outcome: "paid" }}
              label="Simular pagamento aprovado"
              variant="primary"
            />
            <InlineAction
              action={simulatePaymentAction}
              fields={{ paymentId: p.id, outcome: "failed" }}
              label="Simular pagamento recusado"
            />
          </div>
        </section>
      ) : null}

      {p.status === "failed" || p.status === "overdue" || p.status === "cancelled" ? (
        <p>
          <Link href={plan ? `/filiacao/contratar/${plan.id}` : `/cursos/${offering?.slug ?? ""}`} className="link">
            Tentar de novo
          </Link>
        </p>
      ) : null}
    </div>
  );
}
