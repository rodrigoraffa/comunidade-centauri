import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Hidden } from "@/components/form";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { AGE_BAND_LABELS, listGuardianMinors, RELATIONSHIP_LABELS } from "@/modules/minors";
import { can } from "@/modules/permissions";
import { revokeGuardianConsentAction } from "./actions";

export const metadata: Metadata = { title: "Painel do responsável" };

const CONSENT_LABELS = {
  pending: "Aguardando aprovação",
  approved: "Aprovada",
  declined: "Não aprovada",
  revoked: "Aprovação retirada",
} as const;

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

/** D-045: o responsável acompanha e controla as contas dos menores ligados a ele. */
export default async function GuardianPanelPage({ searchParams }: PageProps<"/conta/responsavel">) {
  const actor = await requireUser("/conta/responsavel");
  const { decisao } = await searchParams;
  if (!can(actor, "guardian_panel.view")) {
    return (
      <div className="card mx-auto max-w-lg">
        <h1 className="text-xl font-bold">Painel do responsável</h1>
        <p>Este painel é só para adultos responsáveis.</p>
      </div>
    );
  }
  const minors = await listGuardianMinors(getDb(), actor);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Painel do responsável</h1>
      {decisao === "aprovada" ? (
        <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-emerald-950">
          Conta aprovada. Ela já pode ser usada e aparece abaixo.
        </p>
      ) : decisao === "retirada" ? (
        <p role="status" className="rounded-lg border border-slate-300 bg-slate-50 p-4">
          Aprovação retirada. A conta está parada.
        </p>
      ) : decisao === "recusada" ? (
        <p role="status" className="rounded-lg border border-slate-300 bg-slate-50 p-4">
          Pronto. A conta não foi aprovada e continua parada.
        </p>
      ) : null}
      <p className="text-slate-700">
        Aqui aparecem as contas de menores que você aprovou. Você pode retirar a aprovação a qualquer momento: a conta
        para na hora e os dados ficam guardados até a exclusão. Para pedir acesso, correção ou exclusão dos dados, use a{" "}
        <Link href="/suporte" className="link">
          Central de Suporte
        </Link>
        .
      </p>
      {minors.length === 0 ? (
        <p className="card">Nenhuma conta de menor ligada a você.</p>
      ) : (
        <ul className="space-y-3">
          {minors.map((m) => (
            <li key={m.userId} className="card space-y-2">
              <p className="font-semibold">{m.displayName}</p>
              <dl className="grid gap-1 text-sm sm:grid-cols-2">
                <div>
                  <dt className="inline text-slate-600">Faixa: </dt>
                  <dd className="inline">{AGE_BAND_LABELS[m.ageBand]}</dd>
                </div>
                <div>
                  <dt className="inline text-slate-600">Situação: </dt>
                  <dd className="inline">{CONSENT_LABELS[m.consentStatus]}</dd>
                </div>
                <div>
                  <dt className="inline text-slate-600">Parentesco: </dt>
                  <dd className="inline">{m.relationship ? RELATIONSHIP_LABELS[m.relationship] : "—"}</dd>
                </div>
                <div>
                  <dt className="inline text-slate-600">Decisão em: </dt>
                  <dd className="inline">{m.decidedAt ? dateFmt.format(m.decidedAt) : "—"}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="inline text-slate-600">Escolas e clubes: </dt>
                  <dd className="inline">{m.organizations.length ? m.organizations.join(", ") : "nenhum"}</dd>
                </div>
              </dl>
              {m.consentStatus === "approved" ? (
                <ActionForm action={revokeGuardianConsentAction} submitLabel="Retirar aprovação">
                  <Hidden values={{ minorUserId: m.userId }} />
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
