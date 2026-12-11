import type { Metadata } from "next";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { formatBRL, listPlansForAdmin, MODALITY_LABELS, PLAN_STATUS_LABELS } from "@/modules/affiliations";
import { can } from "@/modules/permissions";
import {
  createPlanAction,
  deletePlanAction,
  retirePlanAction,
  reviewPlanAction,
  submitPlanAction,
  updatePlanAction,
} from "./actions";
import { PlanForm } from "./plan-form";

export const metadata: Metadata = { title: "Planos de filiação" };

export default async function PlansAdminPage() {
  const actor = await requireAdmin("plans.manage");
  const list = await listPlansForAdmin(getDb(), actor);
  const isApprover = can(actor, "plans.approve");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Planos de filiação</h1>
        <p className="text-slate-700">
          Preços e benefícios são decisão do Clube: o plano nasce como rascunho e só vai à venda depois da aprovação do
          superadministrador. Plano aprovado não muda preço nem direitos; para mudar, crie outro e encerre o antigo.
        </p>
      </div>

      <section className="space-y-3" aria-labelledby="lista">
        <h2 id="lista" className="text-lg font-semibold">
          Planos ({list.length})
        </h2>
        {list.length === 0 ? <p className="card">Nenhum plano cadastrado.</p> : null}
        <ul className="space-y-3">
          {list.map((p) => (
            <li key={p.id} className="card space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold">
                  {p.name} <span className="text-sm font-normal text-slate-600">{MODALITY_LABELS[p.modality]}</span>
                </h3>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-sm">{PLAN_STATUS_LABELS[p.status]}</span>
              </div>
              <p className="text-sm">
                {p.channel === "instagram"
                  ? "Assinatura do Instagram (cobrança lá)"
                  : `${formatBRL(p.priceCents)} por ${p.durationMonths} ${p.durationMonths === 1 ? "mês" : "meses"}`}
                {p.grantsSupporterArea ? " · área do Membro Apoiador" : ""}
                {p.grantsExclusiveMaterials ? " · materiais exclusivos" : ""}
                {p.grantsPrivateForums ? " · fóruns privados" : ""}
              </p>
              <div className="flex flex-wrap gap-2">
                {p.status === "draft" ? (
                  <>
                    <InlineAction
                      action={submitPlanAction}
                      fields={{ id: p.id }}
                      label="Enviar para aprovação"
                      variant="primary"
                    />
                    <InlineAction action={deletePlanAction} fields={{ id: p.id }} label="Apagar" variant="danger" />
                  </>
                ) : null}
                {p.status === "pending_approval" && isApprover ? (
                  <>
                    <InlineAction
                      action={reviewPlanAction}
                      fields={{ id: p.id, approve: "true" }}
                      label="Aprovar e pôr à venda"
                      variant="primary"
                    />
                    <InlineAction action={reviewPlanAction} fields={{ id: p.id, approve: "false" }} label="Devolver" />
                  </>
                ) : null}
                {p.status === "active" && isApprover ? (
                  <InlineAction
                    action={retirePlanAction}
                    fields={{ id: p.id }}
                    label="Encerrar venda"
                    variant="danger"
                  />
                ) : null}
              </div>
              {p.status === "draft" ? (
                <details>
                  <summary className="cursor-pointer text-sm underline underline-offset-2">Editar rascunho</summary>
                  <div className="mt-3">
                    <PlanForm action={updatePlanAction} submitLabel="Salvar rascunho" values={p} />
                  </div>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-3" aria-labelledby="novo">
        <h2 id="novo" className="text-lg font-semibold">
          Novo plano
        </h2>
        <PlanForm action={createPlanAction} submitLabel="Criar rascunho" />
      </section>
    </div>
  );
}
