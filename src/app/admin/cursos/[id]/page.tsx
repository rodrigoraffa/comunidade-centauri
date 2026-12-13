import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Field, Hidden, ImageField } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { requireAdmin } from "@/modules/accounts/session";
import { formatBRL } from "@/modules/affiliations";
import {
  formatDateTime,
  getOfferingAdmin,
  KIND_LABELS,
  OFFERING_STATUS_LABELS,
  REGISTRATION_STATUS_LABELS,
} from "@/modules/courses";
import { LOGO_ACCEPT, MAX_LOGO_BYTES } from "@/modules/organizations";
import { can } from "@/modules/permissions";
import {
  addSessionAction,
  attendanceAction,
  cancelOfferingAction,
  deleteOfferingAction,
  finishOfferingAction,
  issueCertificatesAction,
  offeringCoverAction,
  publishOfferingAction,
  removeSessionAction,
  reviewOfferingAction,
  revokeCertificateAction,
  updateOfferingAction,
} from "../actions";
import { OfferingForm } from "../offering-form";

export const metadata: Metadata = { title: "Curso ou evento" };

export default async function OfferingAdminPage({ params }: PageProps<"/admin/cursos/[id]">) {
  const { id } = await params;
  const actor = await requireAdmin("courses.manage");
  let data;
  try {
    data = await getOfferingAdmin(getDb(), actor, id);
  } catch (e) {
    if (e instanceof DomainError) notFound();
    throw e;
  }
  const { offering: o, sessions, registrations } = data;
  const confirmed = registrations.filter((r) => r.status === "confirmed");
  const editable = o.status !== "cancelled" && o.status !== "finished";
  const isApprover = can(actor, "courses.approve");

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link href="/admin/cursos" className="link text-sm">
          ← Cursos e eventos
        </Link>
        <h1 className="text-2xl font-bold">{o.title}</h1>
        <p className="text-slate-700">
          {KIND_LABELS[o.kind]} · {OFFERING_STATUS_LABELS[o.status]} · {formatDateTime(o.startsAt)} ·{" "}
          {o.priceCents === 0 ? "gratuito" : formatBRL(o.priceCents)}
          {o.affiliatePriceCents !== null ? ` (filiados: ${formatBRL(o.affiliatePriceCents)})` : ""}
        </p>
        <div className="flex flex-wrap gap-2 pt-2">
          {o.status !== "draft" ? (
            <Link href={`/cursos/${o.slug}`} className="btn-secondary px-3 py-1.5">
              Ver página
            </Link>
          ) : null}
          <a href={`/admin/cursos/${o.id}/csv`} className="btn-secondary px-3 py-1.5" download>
            Inscritos (CSV)
          </a>
          {o.status === "draft" ? (
            <>
              <InlineAction
                action={publishOfferingAction}
                fields={{ id: o.id }}
                label={o.priceCents > 0 ? "Enviar preço para aprovação" : "Publicar"}
                variant="primary"
              />
              <InlineAction
                action={deleteOfferingAction}
                fields={{ id: o.id }}
                label="Apagar rascunho"
                variant="danger"
              />
            </>
          ) : null}
          {o.status === "pending_approval" && isApprover ? (
            <>
              <InlineAction
                action={reviewOfferingAction}
                fields={{ id: o.id, approve: "true" }}
                label="Aprovar preço e publicar"
                variant="primary"
              />
              <InlineAction action={reviewOfferingAction} fields={{ id: o.id, approve: "false" }} label="Devolver" />
            </>
          ) : null}
          {o.status === "published" ? (
            <InlineAction action={finishOfferingAction} fields={{ id: o.id }} label="Encerrar" />
          ) : null}
          {o.status === "finished" && o.certificate ? (
            <InlineAction
              action={issueCertificatesAction}
              fields={{ id: o.id }}
              label="Emitir certificados"
              variant="primary"
            />
          ) : null}
        </div>
        {o.status === "pending_approval" && !isApprover ? (
          <p className="text-sm text-amber-900">Aguardando o superadministrador aprovar o preço.</p>
        ) : null}
      </div>

      <section className="card space-y-3" aria-labelledby="inscritos">
        <h2 id="inscritos" className="text-lg font-semibold">
          Inscritos ({confirmed.length} confirmados{o.seats ? ` de ${o.seats} vagas` : ""})
        </h2>
        {registrations.length === 0 ? (
          <p>Nenhuma inscrição ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-1 pr-3">Nome</th>
                  <th className="py-1 pr-3">Situação</th>
                  <th className="py-1 pr-3">Valor</th>
                  <th className="py-1 pr-3">Frequência</th>
                  <th className="py-1">Certificado</th>
                </tr>
              </thead>
              <tbody>
                {registrations.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 align-top">
                    <td className="py-1 pr-3">{r.name}</td>
                    <td className="py-1 pr-3">{REGISTRATION_STATUS_LABELS[r.status]}</td>
                    <td className="py-1 pr-3">
                      {r.priceCents === 0 ? "—" : formatBRL(r.priceCents)}
                      {r.affiliatePrice ? " (filiado)" : ""}
                    </td>
                    <td className="py-1 pr-3">{r.status === "confirmed" ? `${r.attendancePct}%` : "—"}</td>
                    <td className="py-1">
                      {r.certificate ? (
                        r.certificate.revokedAt ? (
                          <span>{r.certificate.code} (cancelado)</span>
                        ) : (
                          <details>
                            <summary className="cursor-pointer font-mono">{r.certificate.code}</summary>
                            <InlineAction
                              action={revokeCertificateAction}
                              fields={{ certificateId: r.certificate.id, offeringId: o.id }}
                              label="Cancelar certificado"
                              variant="danger"
                              className="mt-2 flex flex-col items-start gap-2"
                            >
                              <label className="text-sm">
                                Motivo
                                <input name="reason" required minLength={5} maxLength={500} className="input" />
                              </label>
                            </InlineAction>
                          </details>
                        )
                      ) : r.eligible ? (
                        "apto"
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card space-y-3" aria-labelledby="encontros">
        <h2 id="encontros" className="text-lg font-semibold">
          Encontros e presença
        </h2>
        <p className="text-sm text-slate-600">
          A frequência considera os encontros cadastrados. Sem encontros, todo inscrito confirmado é considerado
          presente.
        </p>
        {sessions.map((s) => (
          <details key={s.id} className="rounded border border-slate-200 p-3">
            <summary className="cursor-pointer font-medium">
              {s.title} · {formatDateTime(s.startsAt)}
            </summary>
            <div className="mt-3 space-y-3">
              {confirmed.length === 0 ? (
                <p className="text-sm">Sem inscritos confirmados.</p>
              ) : (
                <ActionForm action={attendanceAction} submitLabel="Salvar presença">
                  <Hidden values={{ sessionId: s.id, offeringId: o.id }} />
                  <fieldset className="space-y-1">
                    <legend className="text-sm font-medium">Marque quem esteve presente</legend>
                    {confirmed.map((r) => (
                      <label key={r.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="present"
                          value={r.id}
                          defaultChecked={r.present.has(s.id)}
                          className="h-4 w-4 accent-[var(--color-brand-700)]"
                        />
                        {r.name}
                      </label>
                    ))}
                  </fieldset>
                </ActionForm>
              )}
              <InlineAction
                action={removeSessionAction}
                fields={{ sessionId: s.id, offeringId: o.id }}
                label="Remover encontro"
                variant="danger"
              />
            </div>
          </details>
        ))}
        {editable ? (
          <ActionForm action={addSessionAction} submitLabel="Incluir encontro" className="grid gap-3 sm:grid-cols-3">
            <Hidden values={{ offeringId: o.id }} />
            <Field name="title" label="Nome do encontro" required maxLength={140} />
            <Field name="startsAt" label="Data e hora" type="datetime-local" required />
          </ActionForm>
        ) : null}
      </section>

      <section className="card space-y-3" aria-labelledby="capa">
        <h2 id="capa" className="text-lg font-semibold">
          Imagem de capa
        </h2>
        {o.coverPath ? (
          // eslint-disable-next-line @next/next/no-img-element -- prévia da capa servida pela rota do curso
          <img
            src={`/cursos/${o.slug}/capa?v=${encodeURIComponent(o.coverPath)}`}
            alt=""
            className="aspect-video w-full max-w-md rounded border object-cover"
          />
        ) : (
          <p className="text-sm text-slate-600">Sem capa. A página do curso fica só com o texto.</p>
        )}
        <ActionForm action={offeringCoverAction} submitLabel={o.coverPath ? "Trocar capa" : "Enviar capa"}>
          <Hidden values={{ id: o.id }} />
          <ImageField
            name="cover"
            label="Imagem"
            accept={LOGO_ACCEPT}
            maxBytes={MAX_LOGO_BYTES}
            hint="Formato 16:9 (por exemplo, 1920 × 1080). PNG, JPEG ou WebP, até 1 MB. Imagens em outro formato são recortadas no centro."
          />
        </ActionForm>
        {o.coverPath ? (
          <InlineAction
            action={offeringCoverAction}
            fields={{ id: o.id, remove: "1" }}
            label="Remover capa"
            variant="danger"
          />
        ) : null}
      </section>

      {editable ? (
        <section className="card space-y-3" aria-labelledby="editar">
          <h2 id="editar" className="text-lg font-semibold">
            Editar
          </h2>
          <OfferingForm action={updateOfferingAction} submitLabel="Salvar alterações" values={o} />
        </section>
      ) : null}

      {editable && o.status !== "draft" ? (
        <section className="card space-y-3 border-red-200" aria-labelledby="cancelar">
          <h2 id="cancelar" className="text-lg font-semibold">
            Cancelar oferta
          </h2>
          <p className="text-sm">
            Os inscritos são avisados. Inscrições pagas devem ser reembolsadas no painel Financeiro.
          </p>
          <ActionForm action={cancelOfferingAction} submitLabel="Cancelar oferta">
            <Hidden values={{ id: o.id }} />
            <Field name="reason" label="Motivo (aparece para os inscritos)" required maxLength={500} />
          </ActionForm>
        </section>
      ) : null}
    </div>
  );
}
