import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Checkbox, Field, Hidden, Select } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { Uploader } from "@/components/uploader";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { formatBytes } from "@/lib/format";
import { requireUser } from "@/modules/accounts/session";
import { formatDateTime, formatDay } from "@/modules/courses";
import { ForbiddenError } from "@/modules/permissions";
import {
  APPLICATION_STATUS_LABELS,
  AWARD_STATUS_LABELS,
  getApplication,
  listEvaluators,
  previewResult,
  SCORE_LABELS,
  SEAL_ATTACHMENT_ACCEPT,
  type Score,
} from "@/modules/seal";
import {
  appealAction,
  assignEvaluatorAction,
  awardStatusAction,
  confirmSealAttachmentAction,
  decideAction,
  declareNoConflictAction,
  declineReviewAction,
  prepareSealAttachmentAction,
  removeSealAttachmentAction,
  saveEvidenceAction,
  saveReviewAction,
  screenAction,
  submitApplicationAction,
  withdrawApplicationAction,
} from "../../actions";

export const metadata: Metadata = { title: "Pedido do Selo Centauri", robots: { index: false } };

const STAGE = { initial: "Avaliação", tiebreak: "Desempate", appeal: "Recurso" } as const;
const HISTORY: Record<string, string> = {
  created: "Pedido criado",
  submitted: "Pedido enviado",
  resubmitted: "Pedido reenviado com complementos",
  accepted: "Aceito para avaliação",
  returned: "Devolvido para complementar",
  withdrawn: "Retirado pela escola",
  "assigned.initial": "Avaliador designado",
  "assigned.tiebreak": "Terceiro avaliador designado (desempate)",
  "assigned.appeal": "Avaliador do recurso designado",
  "review.submitted.initial": "Avaliação enviada",
  "review.submitted.tiebreak": "Avaliação de desempate enviada",
  "review.submitted.appeal": "Avaliação do recurso enviada",
  "evaluator.declined": "Avaliador recusou (conflito de interesse)",
  decided: "Resultado publicado",
  appealed: "Recurso apresentado",
  "appeal.decided": "Recurso decidido",
  "award.suspended": "Selo suspenso",
  "award.active": "Selo reativado",
  "award.cancelled": "Selo cancelado",
};

export default async function SealApplicationPage({ params }: PageProps<"/selo/pedido/[id]">) {
  const { id } = await params;
  const actor = await requireUser(`/selo/pedido/${id}`);
  const db = getDb();
  let page;
  try {
    page = await getApplication(db, actor, id);
  } catch (e) {
    if (e instanceof DomainError || e instanceof ForbiddenError) notFound();
    throw e;
  }
  const { application: app, criteria, viewer, myReview } = page;
  const evidenceBy = new Map(page.evidence.map((e) => [e.criterionId, e.description]));
  const [evaluators, preview] =
    viewer === "admin" ? await Promise.all([listEvaluators(db, actor), previewResult(db, actor, app.id)]) : [[], null];
  const showEvidence = viewer !== "evaluator" || Boolean(myReview?.conflictDeclaredAt);
  const showResult = ["decided", "closed", "appealed"].includes(app.status);
  const maxScore = criteria.reduce((s, c) => s + c.points, 0);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header className="space-y-1">
        <Link href="/selo" className="link text-sm">
          ← Selo Centauri
        </Link>
        <h1 className="text-2xl font-bold">Pedido do Selo: {page.school.name}</h1>
        <p className="text-slate-700">
          {APPLICATION_STATUS_LABELS[app.status]} · critérios “{page.version.title}” ({maxScore} pontos)
          {app.submittedAt ? ` · enviado em ${formatDay(app.submittedAt)}` : ""}
        </p>
      </header>

      {app.status === "returned" && app.returnedNote ? (
        <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3">
          <strong>Complementar:</strong> {app.returnedNote}
        </p>
      ) : null}

      {showResult && viewer !== "evaluator" ? (
        <section className="card space-y-2" aria-labelledby="resultado">
          <h2 id="resultado" className="text-lg font-semibold">
            Resultado
          </h2>
          <p>
            {app.level ? (
              <>
                Selo concedido: <strong>{app.level}</strong>
              </>
            ) : (
              <strong>Selo não concedido nesta avaliação.</strong>
            )}{" "}
            Pontuação: {app.score} de {maxScore}.
          </p>
          {app.opinion ? <p className="whitespace-pre-line">{app.opinion}</p> : null}
          {page.award ? (
            <p className="text-sm">
              Situação do Selo: {AWARD_STATUS_LABELS[page.award.status]} · válido até {formatDay(page.award.validUntil)}{" "}
              · código{" "}
              <Link href={`/selo/verificar/${page.award.code}`} className="link font-mono">
                {page.award.code}
              </Link>
            </p>
          ) : null}
          {app.appealText ? (
            <p className="text-sm">
              <strong>Recurso:</strong> {app.appealText}
            </p>
          ) : null}
          {page.can.appeal ? (
            <ActionForm action={appealAction} submitLabel="Apresentar recurso">
              <Hidden values={{ id: app.id }} />
              <Field
                name="text"
                label={`Recurso (até ${formatDay(page.appealUntil!)})`}
                type="textarea"
                required
                maxLength={4000}
                hint="Aponte os critérios contestados e, se quiser, cite novas evidências do mesmo período."
              />
            </ActionForm>
          ) : null}
        </section>
      ) : null}

      {viewer === "evaluator" && myReview && !myReview.conflictDeclaredAt ? (
        <section className="card space-y-3" aria-labelledby="conflito">
          <h2 id="conflito" className="text-lg font-semibold">
            Conflito de interesse
          </h2>
          <p>
            Antes de ver o pedido, confirme que você não participa nem participou da escola {page.school.name}, não tem
            parentes ou vínculos de trabalho com ela e não tem outro interesse no resultado.
          </p>
          <InlineAction
            action={declareNoConflictAction}
            fields={{ reviewId: myReview.id, applicationId: app.id }}
            label="Declaro que não tenho conflito de interesse"
            variant="primary"
          />
          <details>
            <summary className="cursor-pointer text-sm underline underline-offset-2">Tenho conflito: recusar</summary>
            <ActionForm action={declineReviewAction} submitLabel="Recusar avaliação" className="mt-2 space-y-3">
              <Hidden values={{ reviewId: myReview.id }} />
              <Field name="reason" label="Motivo" required maxLength={500} />
            </ActionForm>
          </details>
        </section>
      ) : null}

      {showEvidence ? (
        <section className="space-y-3" aria-labelledby="evidencias">
          <h2 id="evidencias" className="text-lg font-semibold">
            Evidências por critério
          </h2>
          {criteria.map((c) => (
            <div key={c.id} className="card space-y-2">
              <h3 className="font-semibold">
                {c.position}. {c.title}{" "}
                <span className="text-sm font-normal text-slate-600">
                  · {c.points} pontos{c.mandatory ? " · obrigatório" : ""}
                </span>
              </h3>
              {c.description ? <p className="text-sm">{c.description}</p> : null}
              {c.evidenceHint ? <p className="text-sm text-slate-600">Evidências: {c.evidenceHint}</p> : null}
              {page.can.edit ? (
                <ActionForm action={saveEvidenceAction} submitLabel="Salvar">
                  <Hidden values={{ applicationId: app.id, criterionId: c.id }} />
                  <Field
                    name="description"
                    label="Como a escola atende a este critério"
                    type="textarea"
                    maxLength={4000}
                    defaultValue={evidenceBy.get(c.id) ?? ""}
                    hint="Use números agregados, sem nomes de estudantes."
                  />
                </ActionForm>
              ) : (
                <p className="whitespace-pre-line rounded bg-slate-50 p-2">
                  {evidenceBy.get(c.id) || <em>Sem descrição.</em>}
                </p>
              )}
            </div>
          ))}

          <div className="card space-y-2">
            <h3 className="font-semibold">Documentos</h3>
            {page.attachments.length === 0 ? <p className="text-sm">Nenhum arquivo enviado.</p> : null}
            <ul className="space-y-1">
              {page.attachments.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <a href={`/selo/anexo/${f.id}`} className="link">
                    {f.originalName}
                  </a>
                  <span className="text-slate-600">{formatBytes(f.sizeBytes)}</span>
                  {page.can.edit ? (
                    <InlineAction
                      action={removeSealAttachmentAction}
                      fields={{ attachmentId: f.id, applicationId: app.id }}
                      label="Remover"
                      variant="danger"
                    />
                  ) : null}
                </li>
              ))}
            </ul>
            {page.can.attach ? (
              <Uploader
                label="Anexar documento"
                accept={SEAL_ATTACHMENT_ACCEPT}
                hint="PDF ou imagem (PNG, JPG, WebP), até 10 MB. Fotos sem rostos de estudantes identificáveis."
                prepare={prepareSealAttachmentAction.bind(null, app.id)}
                confirm={confirmSealAttachmentAction.bind(null, app.id)}
              />
            ) : null}
          </div>

          {page.can.edit || page.can.withdraw ? (
            <div className="flex flex-wrap gap-3">
              {page.can.edit ? (
                <InlineAction
                  action={submitApplicationAction}
                  fields={{ id: app.id }}
                  label="Enviar pedido para a equipe Centauri"
                  variant="primary"
                />
              ) : null}
              {page.can.withdraw ? (
                <InlineAction
                  action={withdrawApplicationAction}
                  fields={{ id: app.id }}
                  label="Retirar pedido"
                  variant="danger"
                />
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {viewer === "evaluator" && myReview?.conflictDeclaredAt ? (
        <section className="card space-y-3" aria-labelledby="avaliacao">
          <h2 id="avaliacao" className="text-lg font-semibold">
            Sua avaliação ({STAGE[myReview.stage]})
          </h2>
          {app.appealText ? (
            <p className="rounded bg-amber-50 p-2 text-sm">
              <strong>Recurso da escola:</strong> {app.appealText}
            </p>
          ) : null}
          {myReview.submittedAt ? (
            <>
              <p>
                Enviada em {formatDateTime(myReview.submittedAt)} · {Number(myReview.total)} pontos.
              </p>
              <ul className="list-disc pl-5 text-sm">
                {criteria.map((c) => (
                  <li key={c.id}>
                    {c.title}: {SCORE_LABELS[(myReview.scores[c.id] ?? 0) as Score]}
                  </li>
                ))}
              </ul>
              {myReview.opinion ? <p className="whitespace-pre-line">{myReview.opinion}</p> : null}
            </>
          ) : (
            <ActionForm action={saveReviewAction} submitLabel="Salvar avaliação">
              <Hidden values={{ reviewId: myReview.id, applicationId: app.id }} />
              {criteria.map((c) => (
                <fieldset key={c.id} className="space-y-2 rounded border border-slate-200 p-3">
                  <legend className="px-1 font-medium">
                    {c.position}. {c.title} ({c.points} pontos{c.mandatory ? ", obrigatório" : ""})
                  </legend>
                  <div className="flex flex-wrap gap-4">
                    {([0, 1, 2] as Score[]).map((v) => (
                      <label key={v} className="flex items-center gap-2 text-sm">
                        <input
                          type="radio"
                          name={`score:${c.id}`}
                          value={v}
                          defaultChecked={myReview.scores[c.id] === v}
                          className="h-4 w-4 accent-[var(--color-brand-700)]"
                        />
                        {SCORE_LABELS[v]}
                      </label>
                    ))}
                  </div>
                  <label className="block text-sm">
                    Comentário (opcional)
                    <textarea
                      name={`comment:${c.id}`}
                      defaultValue={myReview.comments[c.id] ?? ""}
                      maxLength={2000}
                      rows={2}
                      className="input"
                    />
                  </label>
                </fieldset>
              ))}
              <Field
                name="opinion"
                label="Parecer"
                type="textarea"
                maxLength={4000}
                defaultValue={myReview.opinion ?? ""}
                hint="Justifique as notas e sugira melhorias para a escola."
              />
              <Checkbox name="final">Enviar como definitiva (depois de enviada, a avaliação não muda)</Checkbox>
            </ActionForm>
          )}
        </section>
      ) : null}

      {viewer === "admin" ? (
        <section className="card space-y-4" aria-labelledby="gestao">
          <h2 id="gestao" className="text-lg font-semibold">
            Gestão (equipe Centauri)
          </h2>

          {app.status === "submitted" ? (
            <div className="space-y-2">
              <h3 className="font-semibold">Conferência inicial</h3>
              <InlineAction
                action={screenAction}
                fields={{ id: app.id, accept: "true" }}
                label="Aceitar para avaliação"
                variant="primary"
              />
              <ActionForm action={screenAction} submitLabel="Devolver para complementar">
                <Hidden values={{ id: app.id, accept: "false" }} />
                <Field name="note" label="O que falta" type="textarea" required maxLength={2000} />
              </ActionForm>
            </div>
          ) : null}

          <div className="space-y-2">
            <h3 className="font-semibold">Avaliadores</h3>
            {page.reviews.length === 0 ? <p className="text-sm">Nenhum designado.</p> : null}
            <ul className="space-y-2 text-sm">
              {page.reviews.map(({ review: r, name }) => (
                <li key={r.id}>
                  <strong>{name}</strong> · {STAGE[r.stage]} ·{" "}
                  {r.submittedAt
                    ? `enviada: ${Number(r.total)} pontos`
                    : r.conflictDeclaredAt
                      ? "em andamento"
                      : "aguardando declaração de conflito"}
                  {r.submittedAt ? (
                    <details>
                      <summary className="cursor-pointer underline underline-offset-2">Ver notas e parecer</summary>
                      <ul className="list-disc pl-5">
                        {criteria.map((c) => (
                          <li key={c.id}>
                            {c.title}: {SCORE_LABELS[(r.scores[c.id] ?? 0) as Score]}
                            {r.comments[c.id] ? ` — ${r.comments[c.id]}` : ""}
                          </li>
                        ))}
                      </ul>
                      {r.opinion ? <p className="whitespace-pre-line">{r.opinion}</p> : null}
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
            {app.status === "in_review" || app.status === "appealed" ? (
              evaluators.length === 0 ? (
                <p className="text-sm text-amber-900">
                  Nenhum avaliador designado na plataforma. O superadministrador designa em{" "}
                  <Link href="/admin/selo" className="link">
                    Painel → Selo Centauri
                  </Link>
                  .
                </p>
              ) : (
                <ActionForm action={assignEvaluatorAction} submitLabel="Designar avaliador">
                  <Hidden values={{ id: app.id }} />
                  <Select
                    name="evaluatorId"
                    label="Avaliador"
                    options={evaluators.map((e) => ({ value: e.userId, label: e.name }))}
                    hint="A plataforma recusa quem participa ou participou da escola nos últimos 2 anos."
                  />
                </ActionForm>
              )
            ) : null}
          </div>

          {preview && (app.status === "in_review" || app.status === "appealed") ? (
            <div className="space-y-2">
              <h3 className="font-semibold">Resultado</h3>
              {preview.ready ? (
                <>
                  <p>
                    Pontuação consolidada: <strong>{preview.score}</strong> de {maxScore} ·{" "}
                    {preview.level ? `nível ${preview.level}` : "sem Selo"}
                    {preview.failedMandatory ? " (critério obrigatório sem pontuação)" : ""}
                  </p>
                  <ActionForm action={decideAction} submitLabel="Publicar resultado">
                    <Hidden values={{ id: app.id }} />
                    <Field
                      name="opinion"
                      label="Parecer consolidado (a escola vê)"
                      type="textarea"
                      required
                      maxLength={4000}
                    />
                  </ActionForm>
                </>
              ) : (
                <p className="text-sm">{preview.reason}</p>
              )}
            </div>
          ) : null}

          {page.award && (page.award.status === "active" || page.award.status === "suspended") ? (
            <div className="space-y-2">
              <h3 className="font-semibold">Situação do Selo</h3>
              <ActionForm action={awardStatusAction} submitLabel="Alterar situação">
                <Hidden values={{ awardId: page.award.id, applicationId: app.id }} />
                <Select
                  name="status"
                  label="Nova situação"
                  options={[
                    ...(page.award.status === "active"
                      ? [{ value: "suspended", label: "Suspender" }]
                      : [{ value: "active", label: "Reativar" }]),
                    { value: "cancelled", label: "Cancelar" },
                  ]}
                />
                <Field name="reason" label="Motivo (a escola vê)" required maxLength={1000} />
              </ActionForm>
            </div>
          ) : null}
        </section>
      ) : null}

      {viewer !== "evaluator" ? (
        <section className="card space-y-2" aria-labelledby="historico">
          <h2 id="historico" className="text-lg font-semibold">
            Histórico
          </h2>
          <ol className="space-y-1 text-sm">
            {page.history.map(({ entry, name }) => (
              <li key={entry.id}>
                {formatDateTime(entry.createdAt)} · {HISTORY[entry.kind] ?? entry.kind}
                {name ? ` · ${name}` : ""}
                {entry.note && viewer === "admin" ? <span className="block text-slate-600">{entry.note}</span> : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}
