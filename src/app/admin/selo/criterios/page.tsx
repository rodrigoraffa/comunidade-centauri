import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Checkbox, Field, Hidden } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import type { SealLevel } from "@/lib/db/schema";
import { requireAdmin } from "@/modules/accounts/session";
import { can } from "@/modules/permissions";
import { listSealVersions, VERSION_STATUS_LABELS } from "@/modules/seal";
import {
  createVersionAction,
  deleteVersionAction,
  removeCriterionAction,
  reviewVersionAction,
  saveCriterionAction,
  submitVersionAction,
  updateVersionAction,
} from "../actions";

export const metadata: Metadata = { title: "Critérios do Selo" };

const levelsText = (l: SealLevel[]) => l.map((x) => `${x.name} = ${x.minScore}`).join("\n");

function VersionFields({
  values,
}: {
  values?: {
    title: string;
    levels: SealLevel[];
    validityMonths: number;
    divergenceThreshold: number;
    appealDays: number;
    retryMonths: number;
  };
}) {
  return (
    <>
      <Field name="title" label="Nome da versão" required maxLength={120} defaultValue={values?.title} />
      <Field
        name="levels"
        label="Níveis (um por linha: Nome = pontuação mínima)"
        type="textarea"
        required
        defaultValue={values ? levelsText(values.levels) : ""}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="validityMonths"
          label="Validade do Selo (meses)"
          type="number"
          required
          defaultValue={values ? String(values.validityMonths) : ""}
        />
        <Field
          name="divergenceThreshold"
          label="Diferença que pede terceiro avaliador (pontos)"
          type="number"
          required
          defaultValue={values ? String(values.divergenceThreshold) : ""}
        />
        <Field
          name="appealDays"
          label="Prazo de recurso (dias)"
          type="number"
          required
          defaultValue={values ? String(values.appealDays) : ""}
        />
        <Field
          name="retryMonths"
          label="Espera para novo pedido sem Selo (meses)"
          type="number"
          required
          defaultValue={values ? String(values.retryMonths) : ""}
        />
      </div>
    </>
  );
}

export default async function SealCriteriaPage() {
  const actor = await requireAdmin("seal.criteria.manage");
  const versions = await listSealVersions(getDb(), actor);
  const isApprover = can(actor, "seal.criteria.approve");
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/selo" className="link text-sm">
          ← Selo Centauri
        </Link>
        <h1 className="text-2xl font-bold">Critérios do Selo</h1>
        <p className="text-slate-700">
          Critérios, pesos, níveis e prazos são decisão institucional: cada versão nasce como rascunho e só passa a
          valer depois de aprovada pelo superadministrador. Versão aprovada não muda; para mudar, crie outra. Cada
          pedido guarda a versão usada.
        </p>
      </div>

      {versions.map((v) => {
        const total = v.criteria.reduce((s, c) => s + c.points, 0);
        const draft = v.status === "draft";
        return (
          <section key={v.id} className="card space-y-3" aria-labelledby={`v-${v.id}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={`v-${v.id}`} className="text-lg font-semibold">
                {v.title}
              </h2>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-sm">{VERSION_STATUS_LABELS[v.status]}</span>
            </div>
            <p className="text-sm text-slate-700">
              {v.criteria.length} critérios · {total} pontos · níveis:{" "}
              {v.levels.map((l) => `${l.name} (${l.minScore})`).join(", ") || "—"} · validade {v.validityMonths} meses ·
              desempate acima de {v.divergenceThreshold} pontos · recurso em {v.appealDays} dias · novo pedido após{" "}
              {v.retryMonths} meses
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="py-1 pr-3">#</th>
                    <th className="py-1 pr-3">Critério</th>
                    <th className="py-1 pr-3">Pontos</th>
                    <th className="py-1">Evidências</th>
                  </tr>
                </thead>
                <tbody>
                  {v.criteria.map((c) => (
                    <tr key={c.id} className="border-b border-slate-100 align-top">
                      <td className="py-1 pr-3">{c.position}</td>
                      <td className="py-1 pr-3">
                        {c.title}
                        {c.mandatory ? " (obrigatório)" : ""}
                        {draft ? (
                          <details>
                            <summary className="cursor-pointer text-xs underline">Editar</summary>
                            <ActionForm
                              action={saveCriterionAction}
                              submitLabel="Salvar critério"
                              className="mt-2 space-y-2"
                            >
                              <Hidden values={{ id: c.id, versionId: v.id }} />
                              <Field name="position" label="Posição" type="number" defaultValue={String(c.position)} />
                              <Field name="title" label="Critério" defaultValue={c.title} />
                              <Field
                                name="description"
                                label="Atende plenamente quando"
                                type="textarea"
                                defaultValue={c.description}
                              />
                              <Field name="evidenceHint" label="Evidências" defaultValue={c.evidenceHint} />
                              <Field name="points" label="Pontos" type="number" defaultValue={String(c.points)} />
                              <Checkbox name="mandatory" defaultChecked={c.mandatory}>
                                Obrigatório
                              </Checkbox>
                            </ActionForm>
                            <InlineAction
                              action={removeCriterionAction}
                              fields={{ id: c.id }}
                              label="Remover"
                              variant="danger"
                            />
                          </details>
                        ) : null}
                      </td>
                      <td className="py-1 pr-3">{c.points}</td>
                      <td className="py-1">{c.evidenceHint}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap gap-2">
              {draft ? (
                <>
                  <InlineAction
                    action={submitVersionAction}
                    fields={{ id: v.id }}
                    label="Enviar para aprovação"
                    variant="primary"
                  />
                  <InlineAction
                    action={deleteVersionAction}
                    fields={{ id: v.id }}
                    label="Apagar rascunho"
                    variant="danger"
                  />
                </>
              ) : null}
              {v.status === "pending_approval" && isApprover ? (
                <>
                  <InlineAction
                    action={reviewVersionAction}
                    fields={{ id: v.id, approve: "true" }}
                    label="Aprovar e pôr em vigor"
                    variant="primary"
                  />
                  <InlineAction action={reviewVersionAction} fields={{ id: v.id, approve: "false" }} label="Devolver" />
                </>
              ) : null}
            </div>

            {draft ? (
              <>
                <details>
                  <summary className="cursor-pointer text-sm underline underline-offset-2">Novo critério</summary>
                  <ActionForm action={saveCriterionAction} submitLabel="Incluir critério" className="mt-3 space-y-3">
                    <Hidden values={{ versionId: v.id }} />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field
                        name="position"
                        label="Posição"
                        type="number"
                        required
                        defaultValue={String(v.criteria.length + 1)}
                      />
                      <Field name="points" label="Pontos" type="number" required />
                    </div>
                    <Field name="title" label="Critério" required maxLength={140} />
                    <Field name="description" label="Atende plenamente quando" type="textarea" maxLength={2000} />
                    <Field name="evidenceHint" label="Evidências" maxLength={1000} />
                    <Checkbox name="mandatory">Obrigatório (zero impede o Selo)</Checkbox>
                  </ActionForm>
                </details>
                <details>
                  <summary className="cursor-pointer text-sm underline underline-offset-2">
                    Editar regras da versão
                  </summary>
                  <ActionForm action={updateVersionAction} submitLabel="Salvar regras" className="mt-3 space-y-3">
                    <Hidden values={{ id: v.id }} />
                    <VersionFields values={v} />
                  </ActionForm>
                </details>
              </>
            ) : null}
          </section>
        );
      })}

      <section className="card space-y-3" aria-labelledby="nova">
        <h2 id="nova" className="text-lg font-semibold">
          Nova versão de critérios
        </h2>
        <ActionForm action={createVersionAction} submitLabel="Criar rascunho">
          <VersionFields />
        </ActionForm>
      </section>
    </div>
  );
}
