import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Checkbox, Hidden, Select } from "@/components/form";
import { getDb } from "@/lib/db";
import { getPaymentProvider } from "@/lib/payments";
import { requireUser } from "@/modules/accounts/session";
import { formatBRL, getPlan, METHOD_LABELS, MODALITY_LABELS, purchaseOptions } from "@/modules/affiliations";
import { purchaseAction } from "../../actions";

export const metadata: Metadata = { title: "Contratar filiação", robots: { index: false } };

const HOW_TO: Record<string, string> = {
  institutional:
    "Este plano é para escolas. Só o administrador institucional de uma escola já aprovada pode contratar.",
  group: "Este plano é para grupos independentes. Só o administrador do grupo pode contratar.",
};

export default async function PurchasePage({ params }: PageProps<"/filiacao/contratar/[planId]">) {
  const { planId } = await params;
  const actor = await requireUser(`/filiacao/contratar/${planId}`);
  const db = getDb();
  const plan = await getPlan(db, planId);
  if (!plan || plan.status !== "active") notFound();
  const provider = getPaymentProvider();
  const holders = (await purchaseOptions(db, actor)).filter((o) => o.modality === plan.modality);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/filiacao" className="link text-sm">
          ← Planos
        </Link>
        <h1 className="mt-1 text-2xl font-bold">Contratar: {plan.name}</h1>
        <p className="text-slate-700">
          {MODALITY_LABELS[plan.modality]} · {formatBRL(plan.priceCents)} por {plan.durationMonths}{" "}
          {plan.durationMonths === 1 ? "mês" : "meses"}
        </p>
      </div>

      {!provider ? (
        <p className="card">A contratação ainda não está disponível.</p>
      ) : holders.length === 0 ? (
        <div className="card space-y-2">
          <p>{HOW_TO[plan.modality] ?? "Você não pode contratar este plano."}</p>
          <Link href="/organizacoes/minhas" className="link">
            Ver minhas organizações
          </Link>
        </div>
      ) : (
        <section className="card space-y-4">
          {provider.sandbox ? (
            <p role="note" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              Ambiente de testes: o pagamento será simulado e nada será cobrado.
            </p>
          ) : null}
          <ActionForm action={purchaseAction} submitLabel="Gerar pagamento">
            <Hidden values={{ planId: plan.id }} />
            {holders.length === 1 ? (
              <>
                <Hidden values={{ holder: holders[0]!.holder }} />
                <p className="text-sm">
                  <strong>Titular:</strong> {holders[0]!.label}
                </p>
              </>
            ) : (
              <Select
                name="holder"
                label="Titular da filiação"
                options={holders.map((h) => ({ value: h.holder, label: h.label }))}
              />
            )}
            <Select
              name="method"
              label="Forma de pagamento"
              options={provider.methods.map((m) => ({ value: m, label: METHOD_LABELS[m] }))}
            />
            <Checkbox name="autoRenew">
              Renovar automaticamente ao fim do período (só com cartão de crédito). Você pode desligar quando quiser.
            </Checkbox>
            <p className="text-sm text-slate-700">
              A filiação começa quando o pagamento for confirmado. Se já houver uma filiação em vigor, o novo período
              começa quando ela terminar. A contratação não concede o Selo Centauri, que tem avaliação própria.
            </p>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
