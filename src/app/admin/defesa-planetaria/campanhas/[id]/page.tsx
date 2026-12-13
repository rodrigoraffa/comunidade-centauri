import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Checkbox, CheckboxGroup, Field, Hidden, Select } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import {
  CAMPAIGN_STATUS_LABELS,
  formatDay,
  getCampaignAdmin,
  listAchievementsForAdmin,
  listTemplates,
  listXpRules,
} from "@/modules/planetary-defense";
import {
  addMilestoneAction,
  addParticipantAction,
  adjustXpAction,
  deleteCampaignAction,
  deleteDetectionAction,
  deleteTeamAction,
  issueBatchAction,
  issueCertificateAction,
  manualAchievementAction,
  markParticipantAction,
  registerActivityAction,
  removeMilestoneAction,
  revokeCertificateAction,
  saveDetectionAction,
  saveTeamAction,
  updateCampaignAction,
  updateParticipantAction,
  validateAllAction,
  validateDetectionAction,
} from "../../actions";
import { PdNav } from "../../_nav";
import { CampaignForm } from "../campaign-form";

export const metadata: Metadata = { title: "Campanha · Defesa Planetária" };

const PARTICIPANT_STATUS = [
  { value: "applied", label: "Inscrição em análise" },
  { value: "active", label: "Aceito (participante)" },
  { value: "rejected", label: "Não aceito" },
  { value: "withdrawn", label: "Desistiu" },
];
const STATUS_LABEL = Object.fromEntries(PARTICIPANT_STATUS.map((s) => [s.value, s.label]));

const DETECTION_STATUS = [
  { value: "preliminary", label: "Detecção preliminar" },
  { value: "provisional", label: "Designação provisória" },
  { value: "not_confirmed", label: "Não confirmada" },
];
const DETECTION_LABEL = Object.fromEntries(DETECTION_STATUS.map((s) => [s.value, s.label]));

export default async function CampaignAdmin({ params }: PageProps<"/admin/defesa-planetaria/campanhas/[id]">) {
  const { id } = await params;
  const actor = await requireAdmin("planetary.manage");
  const db = getDb();
  const data = await getCampaignAdmin(db, actor, id);
  if (!data) notFound();
  const [templates, rules, achievements] = await Promise.all([
    listTemplates(db, actor),
    listXpRules(db),
    listAchievementsForAdmin(db, actor),
  ]);
  const { campaign: c, milestones, teams, participants, detections, credits } = data;
  const teamOptions = [
    { value: "", label: "Sem equipe" },
    ...teams.map((t) => ({ value: t.team.id, label: t.team.name })),
  ];
  const ruleOptions = rules.map((r) => ({ value: r.key, label: `${r.label} (${r.points} XP)` }));
  const manual = achievements.filter((a) => a.achievement.criterion === "manual");
  const active = participants.filter((p) => p.participant.status === "active");
  const pending = participants.filter((p) => p.participant.status === "applied");

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/admin/defesa-planetaria/campanhas" className="link text-sm">
          ← Campanhas
        </Link>
        <h1 className="text-2xl font-bold">{c.title}</h1>
        <p className="text-slate-700">
          {CAMPAIGN_STATUS_LABELS[c.status]}
          {c.statusOverride ? " (definido à mão)" : ""} · {c.teamsCount} equipes · {c.participantsCount} participantes ·{" "}
          {c.preliminaryCount} detecções preliminares{c.published ? "" : " · não publicada"}
        </p>
        <PdNav />
        {c.published ? (
          <Link href={`/defesa-planetaria/campanhas/${c.slug}`} className="link text-sm">
            Abrir a página pública
          </Link>
        ) : null}
      </div>

      <details className="card">
        <summary className="cursor-pointer text-lg font-semibold">Editar dados, datas e resultados</summary>
        <div className="mt-4">
          <CampaignForm action={updateCampaignAction} values={c} templates={templates} submitLabel="Salvar campanha" />
        </div>
      </details>

      <section id="cronograma" className="card space-y-3" aria-labelledby="cron">
        <h2 id="cron" className="text-lg font-semibold">
          Cronograma
        </h2>
        <ul className="space-y-2">
          {milestones.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
              <span>
                <strong>{m.title}</strong> · {formatDay(m.startsOn)}
                {m.endsOn ? ` a ${formatDay(m.endsOn)}` : ""}
                {m.description ? <span className="block text-sm text-slate-600">{m.description}</span> : null}
              </span>
              <InlineAction action={removeMilestoneAction} fields={{ id: m.id }} label="Remover" variant="danger" />
            </li>
          ))}
        </ul>
        <details>
          <summary className="cursor-pointer text-sm underline underline-offset-2">Adicionar etapa</summary>
          <div className="mt-3">
            <ActionForm action={addMilestoneAction} submitLabel="Adicionar">
              <Hidden values={{ campaignId: c.id }} />
              <Field name="title" label="Etapa" maxLength={200} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field name="startsOn" label="Data" type="date" />
                <Field name="endsOn" label="Até (opcional)" type="date" />
              </div>
              <Field name="description" label="Descrição (opcional)" maxLength={2000} />
            </ActionForm>
          </div>
        </details>
      </section>

      <section id="equipes" className="card space-y-3" aria-labelledby="eq">
        <h2 id="eq" className="text-lg font-semibold">
          Equipes ({teams.length})
        </h2>
        <ul className="space-y-2">
          {teams.map(({ team: t, organizationName }) => (
            <li key={t.id} className="border-b pb-2">
              <details>
                <summary className="cursor-pointer">
                  <strong>{t.name}</strong>
                  {t.institution ? ` · ${t.institution}` : ""}
                  {t.city ? ` · ${t.city}` : ""}
                  {organizationName ? ` · ${organizationName}` : ""}
                </summary>
                <div className="mt-3 space-y-3">
                  <TeamForm campaignId={c.id} values={t} />
                  <InlineAction
                    action={deleteTeamAction}
                    fields={{ id: t.id }}
                    label="Apagar equipe"
                    variant="danger"
                  />
                </div>
              </details>
            </li>
          ))}
        </ul>
        <details>
          <summary className="cursor-pointer text-sm underline underline-offset-2">Cadastrar equipe</summary>
          <div className="mt-3">
            <TeamForm campaignId={c.id} />
          </div>
        </details>
      </section>

      <section id="participantes" className="card space-y-4" aria-labelledby="part">
        <h2 id="part" className="text-lg font-semibold">
          Participantes ({participants.length}; {pending.length} aguardando análise)
        </h2>
        <p className="text-sm text-slate-600">
          Fluxo: aceitar a inscrição e definir a equipe → validar a participação ativa (lança o XP de participação e
          libera o certificado) → registrar a conclusão (XP de campanha finalizada) → emitir o certificado. Nomes
          completos e e-mails aparecem só aqui.
        </p>
        <div className="flex flex-wrap gap-2">
          <InlineAction
            action={validateAllAction}
            fields={{ campaignId: c.id }}
            label={`Validar participação de todos os aceitos (${active.length})`}
          />
          <InlineAction
            action={issueBatchAction}
            fields={{ campaignId: c.id }}
            label="Emitir certificados em lote"
            variant="primary"
          />
        </div>
        <ul className="space-y-3">
          {participants.map((p) => {
            const x = p.participant;
            const cert = p.certificateCode && !p.certificateRevoked ? p.certificateCode : null;
            return (
              <li key={x.id} className="rounded-lg border p-3">
                <details>
                  <summary className="cursor-pointer">
                    <strong>{x.fullName}</strong>
                    {p.displayName ? ` (${p.displayName})` : " (sem conta)"} · {STATUS_LABEL[x.status]}
                    {p.teamName ? ` · ${p.teamName}` : ""}
                    {x.validatedAt ? " · participação validada" : ""}
                    {x.completedAt ? " · concluiu" : ""}
                    {cert ? ` · certificado ${cert}` : ""}
                  </summary>
                  <div className="mt-3 space-y-4">
                    {p.email ? <p className="text-sm text-slate-600">E-mail da conta: {p.email}</p> : null}
                    {x.applicationNote ? <p className="text-sm">Nota da inscrição: {x.applicationNote}</p> : null}
                    <ActionForm action={updateParticipantAction} submitLabel="Salvar participante">
                      <Hidden values={{ id: x.id }} />
                      <div className="grid gap-4 sm:grid-cols-3">
                        <Field name="fullName" label="Nome completo (certificado)" defaultValue={x.fullName} />
                        <Select name="teamId" label="Equipe" options={teamOptions} defaultValue={x.teamId ?? ""} />
                        <Select name="status" label="Situação" options={PARTICIPANT_STATUS} defaultValue={x.status} />
                      </div>
                      <Field name="coordinationNotes" label="Observações internas" defaultValue={x.coordinationNotes} />
                    </ActionForm>
                    {x.status === "active" ? (
                      <div className="flex flex-wrap gap-2">
                        {!x.validatedAt ? (
                          <InlineAction
                            action={markParticipantAction}
                            fields={{ id: x.id, mark: "validated" }}
                            label="Validar participação ativa"
                            variant="primary"
                          />
                        ) : (
                          <>
                            {!x.completedAt ? (
                              <InlineAction
                                action={markParticipantAction}
                                fields={{ id: x.id, mark: "completed" }}
                                label="Registrar conclusão da campanha"
                              />
                            ) : null}
                            {!cert ? (
                              <>
                                <InlineAction
                                  action={issueCertificateAction}
                                  fields={{ participantId: x.id }}
                                  label="Emitir certificado"
                                  variant="primary"
                                />
                                <InlineAction
                                  action={markParticipantAction}
                                  fields={{ id: x.id, mark: "unvalidate" }}
                                  label="Desfazer validação"
                                  variant="danger"
                                />
                              </>
                            ) : (
                              <a
                                className="btn-secondary px-3 py-1.5"
                                href={`/defesa-planetaria/certificados/${cert}/pdf`}
                              >
                                Baixar certificado
                              </a>
                            )}
                          </>
                        )}
                      </div>
                    ) : null}
                    {cert ? (
                      <InlineAction
                        action={revokeCertificateAction}
                        fields={{ certificateId: p.certificateId! }}
                        label="Revogar certificado"
                        variant="danger"
                      >
                        <label className="text-sm">
                          Motivo <input name="reason" className="input inline-block w-56" maxLength={500} required />
                        </label>
                      </InlineAction>
                    ) : null}
                    {x.userId && x.status === "active" ? (
                      <div className="grid gap-4 lg:grid-cols-3">
                        <div className="rounded-md bg-slate-50 p-3">
                          <p className="mb-2 text-sm font-semibold">Registrar atividade</p>
                          <ActionForm action={registerActivityAction} submitLabel="Registrar">
                            <Hidden values={{ participantId: x.id }} />
                            <Select name="ruleKey" label="Regra" options={ruleOptions} defaultValue="guided_activity" />
                            <Field name="description" label="O que foi feito" maxLength={500} />
                            <Checkbox name="validateNow" defaultChecked>
                              Já validada pela coordenação (lança o XP agora)
                            </Checkbox>
                          </ActionForm>
                        </div>
                        <div className="rounded-md bg-slate-50 p-3">
                          <p className="mb-2 text-sm font-semibold">Ajustar XP</p>
                          <ActionForm action={adjustXpAction} submitLabel="Lançar ajuste">
                            <Hidden values={{ participantId: x.id }} />
                            <Field name="points" label="Pontos (use − para tirar)" inputMode="numeric" />
                            <Field name="reason" label="Motivo" maxLength={300} />
                          </ActionForm>
                        </div>
                        {manual.length ? (
                          <div className="rounded-md bg-slate-50 p-3">
                            <p className="mb-2 text-sm font-semibold">Conquista especial</p>
                            {manual.map(({ achievement: a }) => (
                              <div key={a.id} className="flex flex-wrap items-center gap-2 py-1">
                                <span className="text-sm">{a.name}</span>
                                <InlineAction
                                  action={manualAchievementAction}
                                  fields={{ userId: x.userId!, achievementId: a.id, grant: "1" }}
                                  label="Conceder"
                                />
                                <InlineAction
                                  action={manualAchievementAction}
                                  fields={{ userId: x.userId!, achievementId: a.id, grant: "0" }}
                                  label="Retirar"
                                  variant="danger"
                                />
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
        <details>
          <summary className="cursor-pointer text-sm underline underline-offset-2">Cadastrar participante</summary>
          <div className="mt-3">
            <ActionForm action={addParticipantAction} submitLabel="Cadastrar">
              <Hidden values={{ campaignId: c.id }} />
              <div className="grid gap-4 sm:grid-cols-3">
                <Field name="fullName" label="Nome completo" maxLength={120} />
                <Field
                  name="email"
                  label="E-mail da conta (opcional)"
                  type="email"
                  hint="Liga à conta na plataforma (XP, painel e certificado). Vazio: só o nome."
                />
                <Select name="teamId" label="Equipe" options={teamOptions} />
              </div>
            </ActionForm>
          </div>
        </details>
      </section>

      <section id="deteccoes" className="card space-y-3" aria-labelledby="det">
        <h2 id="det" className="text-lg font-semibold">
          Detecções ({detections.length})
        </h2>
        <p className="text-sm text-slate-600">
          Registre as detecções enviadas pelas equipes. Elas aparecem como preliminares na página pública. O XP de
          contribuição só entra quando a coordenação valida, e só para os participantes creditados.
        </p>
        <ul className="space-y-2">
          {detections.map(({ detection: d, teamName }) => (
            <li key={d.id} className="rounded-lg border p-3">
              <details>
                <summary className="cursor-pointer">
                  <span className="font-mono">{d.designation}</span> · {DETECTION_LABEL[d.status]}
                  {teamName ? ` · ${teamName}` : ""}
                  {d.validatedAt ? " · validada pela coordenação" : " · sem validação"}
                </summary>
                <div className="mt-3 space-y-3">
                  <DetectionForm
                    campaignId={c.id}
                    teamOptions={teamOptions}
                    participants={active}
                    values={{
                      ...d,
                      credited: credits.filter((k) => k.detectionId === d.id).map((k) => k.participantId),
                    }}
                  />
                  <div className="flex flex-wrap gap-2">
                    {!d.validatedAt && d.status !== "not_confirmed" ? (
                      <InlineAction
                        action={validateDetectionAction}
                        fields={{ id: d.id }}
                        label="Validar (coordenação)"
                        variant="primary"
                      />
                    ) : null}
                    {!d.validatedAt ? (
                      <InlineAction
                        action={deleteDetectionAction}
                        fields={{ id: d.id }}
                        label="Apagar"
                        variant="danger"
                      />
                    ) : null}
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
        <details>
          <summary className="cursor-pointer text-sm underline underline-offset-2">Registrar detecção</summary>
          <div className="mt-3">
            <DetectionForm campaignId={c.id} teamOptions={teamOptions} participants={active} />
          </div>
        </details>
      </section>

      <section className="card space-y-2 border-red-200" aria-labelledby="apagar">
        <h2 id="apagar" className="font-semibold">
          Apagar campanha
        </h2>
        <p className="text-sm text-slate-600">
          Só é possível apagar uma campanha sem participantes. Para tirar do ar, desmarque “Publicada”.
        </p>
        <InlineAction action={deleteCampaignAction} fields={{ id: c.id }} label="Apagar campanha" variant="danger" />
      </section>
    </div>
  );
}

function TeamForm({
  campaignId,
  values,
}: {
  campaignId: string;
  values?: { id: string; name: string; institution: string; city: string };
}) {
  return (
    <ActionForm action={saveTeamAction} submitLabel={values ? "Salvar equipe" : "Cadastrar equipe"}>
      <Hidden values={{ campaignId, id: values?.id ?? "" }} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="name" label="Nome da equipe" defaultValue={values?.name} maxLength={120} />
        <Field name="institution" label="Escola ou instituição" defaultValue={values?.institution} maxLength={200} />
        <Field name="city" label="Cidade/UF" defaultValue={values?.city} maxLength={120} />
        <Field
          name="organizationSlug"
          label="Organização na plataforma (opcional)"
          hint="O final do endereço /o/… da escola ou clube."
        />
      </div>
    </ActionForm>
  );
}

function DetectionForm({
  campaignId,
  teamOptions,
  participants,
  values,
}: {
  campaignId: string;
  teamOptions: { value: string; label: string }[];
  participants: { participant: { id: string; fullName: string }; teamName: string | null }[];
  values?: {
    id: string;
    designation: string;
    observedOn: string | null;
    status: string;
    teamId: string | null;
    notes: string;
    credited: string[];
  };
}) {
  return (
    <ActionForm action={saveDetectionAction} submitLabel={values ? "Salvar detecção" : "Registrar detecção"}>
      <Hidden values={{ campaignId, id: values?.id ?? "" }} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="designation"
          label="Designação (ex.: código provisório)"
          defaultValue={values?.designation}
          maxLength={60}
        />
        <Field name="observedOn" label="Data da observação" type="date" defaultValue={values?.observedOn ?? ""} />
        <Select
          name="status"
          label="Situação"
          options={DETECTION_STATUS}
          defaultValue={values?.status ?? "preliminary"}
        />
        <Select name="teamId" label="Equipe" options={teamOptions} defaultValue={values?.teamId ?? ""} />
      </div>
      <Field name="notes" label="Observações" defaultValue={values?.notes} maxLength={2000} />
      {participants.length ? (
        <CheckboxGroup
          name="participantIds"
          legend="Participantes creditados"
          options={participants.map((p) => ({
            value: p.participant.id,
            label: `${p.participant.fullName}${p.teamName ? ` (${p.teamName})` : ""}`,
          }))}
          defaultValues={values?.credited ?? []}
        />
      ) : null}
    </ActionForm>
  );
}
