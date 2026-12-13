import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Field } from "@/components/form";
import { Icon } from "@/components/icons";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { getOwnProfile } from "@/modules/accounts";
import { can } from "@/modules/permissions";
import {
  achievementGallery,
  campaignCountdowns,
  canApplyNow,
  formatDay,
  formatLabel,
  formatPeriod,
  getPublishedCampaign,
  LEVEL_LABELS,
  listPublishedPlatforms,
  listPublishedResources,
  myParticipationIn,
} from "@/modules/planetary-defense";
import { applyAction, withdrawAction } from "../../actions";
import { Countdown } from "../../_components/countdown";
import { DarkAction } from "../../_components/dark-action";
import { MemberGate, Panel, Stat, StatusBadge } from "../../_components/ui";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "sobre", label: "Sobre a campanha" },
  { key: "cronograma", label: "Cronograma" },
  { key: "equipes", label: "Equipes e participantes" },
  { key: "plataformas", label: "Plataformas de análise" },
  { key: "materiais", label: "Materiais de estudo" },
  { key: "resultados", label: "Resultados" },
  { key: "certificados", label: "Certificados" },
  { key: "conquistas", label: "Conquistas" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const DETECTION_LABELS = {
  preliminary: "Detecção preliminar",
  provisional: "Designação provisória",
  not_confirmed: "Não confirmada",
} as const;

const PARTICIPATION_LABELS = {
  applied: "Inscrição em análise",
  active: "Participante",
  withdrawn: "Inscrição cancelada",
  rejected: "Inscrição não aceita",
} as const;

export async function generateMetadata({
  params,
}: PageProps<"/defesa-planetaria/campanhas/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPublishedCampaign(getDb(), slug);
  return { title: data?.campaign.title ?? "Campanha" };
}

function Paragraphs({ text }: { text: string }) {
  const parts = text.split(/\n{2,}/).filter((p) => p.trim());
  return (
    <div className="space-y-3 text-brand-100">
      {parts.map((p, i) => (
        <p key={i} className="whitespace-pre-line">
          {p}
        </p>
      ))}
    </div>
  );
}

export default async function CampaignPage({ params, searchParams }: PageProps<"/defesa-planetaria/campanhas/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  const db = getDb();
  const now = new Date();
  const data = await getPublishedCampaign(db, slug, now);
  if (!data) notFound();
  const { campaign: c, milestones, teams, detections } = data;
  const actor = await getCurrentActor();
  const member = can(actor, "planetary.member");
  const tab: Tab = TABS.some((t) => t.key === sp.aba) ? (sp.aba as Tab) : "sobre";
  const base = `/defesa-planetaria/campanhas/${c.slug}`;

  const mine = member ? await myParticipationIn(db, actor.userId!, c.id) : null;
  const profile = member ? await getOwnProfile(db, actor) : null;
  const countdowns = campaignCountdowns(c, now);
  const applyOpen = canApplyNow(c, now);

  return (
    <div className="space-y-8">
      <header className="space-y-4">
        <Link href="/defesa-planetaria/campanhas" className="text-sm text-brand-200 underline underline-offset-2">
          ← Todas as campanhas
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-mono text-xs uppercase tracking-widest text-brand-200">
            {c.number ? `Campanha ${String(c.number).padStart(2, "0")}` : "Campanha"} · {c.year}
          </p>
          <StatusBadge status={c.status} />
        </div>
        <h1 className="display text-4xl text-white sm:text-5xl">{c.title}</h1>
        {c.summary ? <p className="max-w-3xl text-lg text-brand-100">{c.summary}</p> : null}
        <div className="flex flex-wrap gap-x-8 gap-y-1 text-sm text-brand-100">
          <p>
            <span className="text-brand-200">Realização:</span> {formatPeriod(c.startsOn, c.endsOn)}
          </p>
          {c.registrationStartsOn && c.registrationEndsOn ? (
            <p>
              <span className="text-brand-200">Inscrições:</span>{" "}
              {formatPeriod(c.registrationStartsOn, c.registrationEndsOn)}
            </p>
          ) : null}
        </div>
        {countdowns.length ? (
          <div className="grid max-w-xl gap-2 sm:grid-cols-2">
            {countdowns.map((cd) => (
              <Countdown key={cd.label} label={cd.label} target={cd.target} initialNow={now.toISOString()} />
            ))}
          </div>
        ) : null}
      </header>

      <nav aria-label="Seções da campanha" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex min-w-max gap-1">
          {TABS.map((t) => (
            <li key={t.key}>
              <Link
                href={`${base}?aba=${t.key}`}
                aria-current={tab === t.key ? "page" : undefined}
                className="block rounded-full border border-white/15 px-3 py-1.5 text-sm text-brand-100 hover:bg-white/10 aria-[current=page]:border-star-400 aria-[current=page]:bg-star-400 aria-[current=page]:font-semibold aria-[current=page]:text-brand-900"
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-label={TABS.find((t) => t.key === tab)!.label} className="space-y-6">
        {tab === "sobre" ? (
          <>
            {c.about ? <Paragraphs text={c.about} /> : <p className="text-brand-100">{c.summary}</p>}
            {c.participationInfo ? (
              <Panel>
                <h2 className="mb-2 font-semibold text-white">Como participar</h2>
                <Paragraphs text={c.participationInfo} />
              </Panel>
            ) : null}
            <div id="inscricao" className="scroll-mt-24">
              {mine ? (
                <Panel className="space-y-2">
                  <p className="font-semibold text-white">
                    Sua situação: {PARTICIPATION_LABELS[mine.participant.status]}
                    {mine.teamName ? ` · Equipe ${mine.teamName}` : ""}
                  </p>
                  {mine.participant.status === "applied" ? (
                    <DarkAction
                      action={withdrawAction}
                      fields={{ campaignId: c.id }}
                      label="Cancelar inscrição"
                      variant="ghost"
                    />
                  ) : null}
                </Panel>
              ) : null}
              {applyOpen && (!mine || mine.participant.status === "withdrawn") ? (
                member ? (
                  <div className="max-w-xl rounded-xl bg-white p-5 text-slate-900">
                    <h2 className="mb-3 text-lg font-semibold">Inscrição na campanha</h2>
                    <ActionForm action={applyAction} submitLabel="Enviar inscrição">
                      <input type="hidden" name="campaignId" value={c.id} />
                      <Field
                        name="fullName"
                        label="Nome completo"
                        defaultValue={profile?.fullName ?? ""}
                        maxLength={120}
                        hint="Vai no certificado de participação. Só você e a coordenação veem."
                      />
                      <Field
                        name="note"
                        label="Escola, clube ou equipe (opcional)"
                        maxLength={1000}
                        hint="Ajuda a coordenação a montar as equipes."
                      />
                    </ActionForm>
                  </div>
                ) : (
                  <MemberGate next={`${base}?aba=sobre#inscricao`} />
                )
              ) : null}
              {c.status === "registration_open" && c.registrationMode === "external" && c.registrationUrl ? (
                <a
                  href={c.registrationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-md bg-star-400 px-4 py-2 font-semibold text-brand-900 hover:bg-star-500"
                >
                  Fazer inscrição <Icon name="external" className="h-4 w-4" />
                  <span className="sr-only">(abre em nova aba)</span>
                </a>
              ) : null}
            </div>
          </>
        ) : null}

        {tab === "cronograma" ? (
          <ol className="relative space-y-4 border-l border-star-400/40 pl-6">
            {c.registrationStartsOn && c.registrationEndsOn ? (
              <Milestone when={formatPeriod(c.registrationStartsOn, c.registrationEndsOn)} title="Inscrições" text="" />
            ) : null}
            {milestones.map((m) => (
              <Milestone
                key={m.id}
                when={m.endsOn ? formatPeriod(m.startsOn, m.endsOn) : formatDay(m.startsOn)}
                title={m.title}
                text={m.description}
              />
            ))}
            <Milestone when={formatPeriod(c.startsOn, c.endsOn)} title="Realização da campanha" text="" />
          </ol>
        ) : null}

        {tab === "equipes" ? (
          <>
            <div className="grid grid-cols-2 gap-3 md:max-w-lg">
              <Stat value={c.teamsCount} label="equipes participantes" />
              <Stat value={c.participantsCount} label="participantes" />
            </div>
            {teams.length ? (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {teams.map((t) => (
                  <li key={t.id}>
                    <Panel className="h-full space-y-1">
                      <p className="font-semibold text-white">{t.name}</p>
                      {t.organizationName ? (
                        <p className="text-sm">
                          <Link
                            href={`/o/${t.organizationSlug}`}
                            className="text-star-400 underline underline-offset-2"
                          >
                            {t.organizationName}
                          </Link>
                        </p>
                      ) : null}
                      {t.institution ? <p className="text-sm text-brand-100">{t.institution}</p> : null}
                      {t.city ? <p className="text-xs text-brand-200">{t.city}</p> : null}
                      <p className="text-xs text-brand-200">{t.members} participante(s) cadastrado(s)</p>
                    </Panel>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-brand-100">
                As equipes desta campanha ainda não foram cadastradas na plataforma. Os números acima foram informados
                pela coordenação.
              </p>
            )}
            <p className="text-xs text-brand-200">
              Por privacidade, os nomes dos participantes não aparecem nesta página.
            </p>
          </>
        ) : null}

        {tab === "plataformas" ? <PlatformsTab member={member} next={`${base}?aba=plataformas`} /> : null}

        {tab === "materiais" ? (
          <MaterialsTab campaignId={c.id} userId={actor.userId} member={member} next={`${base}?aba=materiais`} />
        ) : null}

        {tab === "resultados" ? (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat value={c.teamsCount} label="equipes" />
              <Stat value={c.participantsCount} label="participantes" />
              <Stat value={c.preliminaryCount} label="detecções preliminares" note="não são asteroides confirmados" />
              <Stat value={c.provisionalCount} label="designações provisórias" />
            </div>
            {c.resultsSummary ? <Paragraphs text={c.resultsSummary} /> : null}
            {detections.length ? (
              <div className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Detecções registradas na campanha</caption>
                  <thead className="bg-white/5 text-brand-200">
                    <tr>
                      <th scope="col" className="px-3 py-2">
                        Designação
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Equipe
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Data
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Situação
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {detections.map((d) => (
                      <tr key={d.id} className="border-t border-white/10">
                        <td className="px-3 py-2 font-mono text-white">{d.designation}</td>
                        <td className="px-3 py-2">{d.teamName ?? "—"}</td>
                        <td className="px-3 py-2">{d.observedOn ? formatDay(d.observedOn) : "—"}</td>
                        <td className="px-3 py-2">{DETECTION_LABELS[d.status]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <p className="text-xs text-brand-200">
              Detecções preliminares são candidatas enviadas para conferência. Só passam a asteroides confirmados depois
              de novas observações independentes; descobertas oficiais dependem dos órgãos responsáveis.
            </p>
          </>
        ) : null}

        {tab === "certificados" ? (
          <Panel className="space-y-3">
            {c.certificatesInfo ? (
              <Paragraphs text={c.certificatesInfo} />
            ) : (
              <p className="text-brand-100">
                Todos os participantes ativos, com participação validada pela coordenação, recebem certificado de
                participação com código de validação. O certificado não é emitido só pelo cadastro.
              </p>
            )}
            {member ? (
              <Link href="/defesa-planetaria/certificados" className="text-star-400 underline underline-offset-2">
                Ver meus certificados
              </Link>
            ) : null}
            <p className="text-sm text-brand-100">
              Recebeu um certificado?{" "}
              <Link href="/certificados" className="text-star-400 underline underline-offset-2">
                Valide pelo código
              </Link>
              .
            </p>
          </Panel>
        ) : null}

        {tab === "conquistas" ? <AchievementsTab userId={member ? actor.userId : null} /> : null}
      </section>
    </div>
  );
}

function Milestone({ when, title, text }: { when: string; title: string; text: string }) {
  return (
    <li className="relative">
      <span
        aria-hidden="true"
        className="absolute -left-[31px] top-1.5 h-3 w-3 rounded-full border-2 border-star-400 bg-space-950"
      />
      <p className="text-xs font-semibold uppercase tracking-wider text-star-400">{when}</p>
      <p className="font-semibold text-white">{title}</p>
      {text ? <p className="text-sm text-brand-100">{text}</p> : null}
    </li>
  );
}

async function PlatformsTab({ member, next }: { member: boolean; next: string }) {
  const platforms = await listPublishedPlatforms(getDb());
  if (!member) return <MemberGate next={next} />;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {platforms.map((p) => (
        <Panel key={p.id} className="space-y-2">
          <p className="font-semibold text-white">{p.name}</p>
          {p.purpose ? <p className="text-sm text-brand-100">{p.purpose}</p> : null}
          <Link href="/defesa-planetaria/estacao" className="text-sm text-star-400 underline underline-offset-2">
            Abrir na Estação de Análise
          </Link>
        </Panel>
      ))}
    </div>
  );
}

async function MaterialsTab({
  campaignId,
  userId,
  member,
  next,
}: {
  campaignId: string;
  userId: string | null;
  member: boolean;
  next: string;
}) {
  if (!member) return <MemberGate next={next} />;
  const list = await listPublishedResources(getDb(), userId, { campaignId });
  if (list.length === 0)
    return (
      <p className="text-brand-100">
        Nenhum material específico desta campanha.{" "}
        <Link href="/defesa-planetaria/biblioteca" className="text-star-400 underline underline-offset-2">
          Veja a Biblioteca do Pesquisador
        </Link>
        .
      </p>
    );
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {list.map((r) => (
        <li key={r.resource.id}>
          <Panel className="flex h-full flex-col gap-1">
            <p className="font-semibold text-white">{r.resource.title}</p>
            <p className="text-xs text-brand-200">
              {r.categoryName} · {LEVEL_LABELS[r.resource.level]} · {formatLabel(r.resource)}
            </p>
            <a
              href={`/defesa-planetaria/biblioteca/${r.resource.id}`}
              className="mt-2 inline-flex items-center gap-1 text-sm text-star-400 underline underline-offset-2"
            >
              <Icon name="download" className="h-4 w-4" /> {r.resource.kind === "link" ? "Abrir" : "Download"}
            </a>
          </Panel>
        </li>
      ))}
    </ul>
  );
}

async function AchievementsTab({ userId }: { userId: string | null }) {
  const gallery = await achievementGallery(getDb(), userId);
  return (
    <div className="space-y-3">
      <p className="text-brand-100">
        Conquistas desbloqueadas ao longo do programa, por participação, aprendizagem e colaboração.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {gallery.map((a) => (
          <li key={a.id}>
            <Panel className="h-full space-y-1">
              <p className="font-semibold text-white">{a.name}</p>
              <p className="text-xs text-brand-100">{a.description}</p>
              {userId ? (
                <p className="text-xs font-semibold text-star-400">{a.unlockedAt ? "Desbloqueada" : "Bloqueada"}</p>
              ) : null}
            </Panel>
          </li>
        ))}
      </ul>
      {userId ? (
        <Link href="/defesa-planetaria/conquistas" className="text-sm text-star-400 underline underline-offset-2">
          Abrir minha galeria de medalhas
        </Link>
      ) : null}
    </div>
  );
}
