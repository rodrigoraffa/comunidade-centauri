import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import {
  achievementGallery,
  CAMPAIGN_STATUS_LABELS,
  formatPeriod,
  memberStats,
  myActivities,
  myCertificates,
  myParticipations,
  myResourceProgress,
  listPublishedVideos,
  rankingEnabled,
  rankingPreference,
  xpHistory,
} from "@/modules/planetary-defense";
import { rankingPreferenceAction, withdrawAction } from "../actions";
import { Badge } from "../_components/badge";
import { DarkAction } from "../_components/dark-action";
import { Panel, SectionTitle, Stat, StatusBadge } from "../_components/ui";

export const metadata: Metadata = { title: "Meu Programa de Defesa Planetária" };
export const dynamic = "force-dynamic";

const PARTICIPATION = {
  applied: "Inscrição em análise",
  active: "Participante",
  withdrawn: "Inscrição cancelada",
  rejected: "Inscrição não aceita",
} as const;

const ACTIVITY = { pending: "Aguardando validação", validated: "Validada", rejected: "Não validada" } as const;

export default async function MyProgramPage() {
  const actor = await requireUser("/defesa-planetaria/meu-programa");
  const db = getDb();
  const userId = actor.userId;
  const [stats, participations, history, activities, gallery, certs, videos, resources, rankingOn, showInRanking] =
    await Promise.all([
      memberStats(db, userId),
      myParticipations(db, userId),
      xpHistory(db, userId),
      myActivities(db, userId),
      achievementGallery(db, userId),
      myCertificates(db, userId),
      listPublishedVideos(db, userId),
      myResourceProgress(db, userId),
      rankingEnabled(db),
      rankingPreference(db, userId),
    ]);
  const ongoing = participations.filter(
    (p) => p.participant.status !== "withdrawn" && p.participant.status !== "rejected" && p.status !== "completed",
  );
  const unlocked = gallery.filter((a) => a.unlockedAt);
  const videosDone = videos.filter((v) => v.completed).length;

  return (
    <div className="space-y-10">
      <SectionTitle
        level={1}
        id="t"
        eyebrow="Painel do participante"
        title="Meu Programa de Defesa Planetária"
        icon="shield"
      >
        <p>Sua trajetória no programa: campanhas, treinamento, pontuação, medalhas e certificados.</p>
      </SectionTitle>

      <section aria-labelledby="indicadores">
        <h2 id="indicadores" className="sr-only">
          Indicadores
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat value={stats.xpTotal} label="XP acumulado" />
          <Stat value={stats.campaignsValidated} label="campanhas com participação validada" />
          <Stat value={`${videosDone}/${videos.length}`} label="vídeos de treinamento" />
          <Stat value={`${unlocked.length}/${gallery.length}`} label="conquistas" />
        </div>
        <p className="mt-2 text-xs text-brand-200">
          XP é a pontuação de engajamento da Comunidade Centauri. Ela não é reconhecimento científico oficial.
          Atividades e contribuições só pontuam depois da validação da coordenação.
        </p>
      </section>

      <section aria-labelledby="andamento" className="space-y-3">
        <h2 id="andamento" className="text-xl font-semibold text-white">
          Campanhas em andamento
        </h2>
        {ongoing.length === 0 ? (
          <Panel className="text-brand-100">
            Você não está em nenhuma campanha agora.{" "}
            <Link href="/defesa-planetaria/campanhas" className="text-star-400 underline underline-offset-2">
              Veja as próximas campanhas
            </Link>
            .
          </Panel>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {ongoing.map((p) => (
              <li key={p.participant.id}>
                <Panel className="space-y-2">
                  <StatusBadge status={p.status} />
                  <p className="font-semibold text-white">
                    <Link href={`/defesa-planetaria/campanhas/${p.campaign.slug}`} className="hover:text-star-400">
                      {p.campaign.title}
                    </Link>
                  </p>
                  <p className="text-sm text-brand-100">
                    {PARTICIPATION[p.participant.status]}
                    {p.teamName ? ` · Equipe ${p.teamName}` : " · equipe a definir"}
                  </p>
                  {p.participant.status === "applied" ? (
                    <DarkAction
                      action={withdrawAction}
                      fields={{ campaignId: p.campaign.id }}
                      label="Cancelar inscrição"
                      variant="ghost"
                    />
                  ) : null}
                </Panel>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="historico" className="space-y-3">
        <h2 id="historico" className="text-xl font-semibold text-white">
          Histórico de participação
        </h2>
        {participations.length === 0 ? (
          <Panel className="text-brand-100">Nenhuma participação registrada ainda.</Panel>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-left text-sm">
              <thead className="bg-white/5 text-brand-200">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Campanha
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Período
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Equipe
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Situação
                  </th>
                  <th scope="col" className="px-3 py-2">
                    Certificado
                  </th>
                </tr>
              </thead>
              <tbody>
                {participations.map((p) => (
                  <tr key={p.participant.id} className="border-t border-white/10">
                    <td className="px-3 py-2 text-white">{p.campaign.title}</td>
                    <td className="px-3 py-2">{formatPeriod(p.campaign.startsOn, p.campaign.endsOn)}</td>
                    <td className="px-3 py-2">{p.teamName ?? "—"}</td>
                    <td className="px-3 py-2">
                      {PARTICIPATION[p.participant.status]}
                      {p.participant.validatedAt ? " · participação validada" : ""} ({CAMPAIGN_STATUS_LABELS[p.status]})
                    </td>
                    <td className="px-3 py-2">
                      {p.certificateCode && !p.certificateRevoked ? (
                        <a
                          href={`/defesa-planetaria/certificados/${p.certificateCode}/pdf`}
                          className="text-star-400 underline underline-offset-2"
                        >
                          Baixar PDF
                        </a>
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

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="formacao" className="space-y-3">
          <h2 id="formacao" className="text-xl font-semibold text-white">
            Treinamento e materiais
          </h2>
          <Panel className="space-y-2 text-sm text-brand-100">
            <p>
              Vídeos concluídos: <strong className="text-white">{videosDone}</strong> de {videos.length}.{" "}
              <Link href="/defesa-planetaria/treinamento" className="text-star-400 underline underline-offset-2">
                Central de Treinamento
              </Link>
            </p>
            <p>
              Materiais acessados: <strong className="text-white">{resources.accessed}</strong> · estudados:{" "}
              <strong className="text-white">{resources.completed}</strong>.{" "}
              <Link href="/defesa-planetaria/biblioteca" className="text-star-400 underline underline-offset-2">
                Biblioteca do Pesquisador
              </Link>
            </p>
          </Panel>
          {activities.length ? (
            <>
              <h3 className="font-semibold text-white">Atividades registradas</h3>
              <ul className="space-y-2">
                {activities.map((a) => (
                  <li key={a.id} className="rounded-lg border border-white/10 px-3 py-2 text-sm">
                    <p className="text-white">{a.description}</p>
                    <p className="text-xs text-brand-200">
                      {a.ruleLabel}
                      {a.campaignTitle ? ` · ${a.campaignTitle}` : ""} · {ACTIVITY[a.status]}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>

        <section aria-labelledby="xp" className="space-y-3">
          <h2 id="xp" className="text-xl font-semibold text-white">
            Pontuação
          </h2>
          {history.length === 0 ? (
            <Panel className="text-sm text-brand-100">
              Seus pontos aparecem aqui. Comece pela Central de Treinamento.
            </Panel>
          ) : (
            <ul className="divide-y divide-white/10 rounded-xl border border-white/10">
              {history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span>
                    <span className="text-white">{h.reason}</span>
                    {h.campaignTitle ? <span className="block text-xs text-brand-200">{h.campaignTitle}</span> : null}
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${h.points > 0 ? "text-emerald-300" : "text-red-300"}`}
                  >
                    {h.points > 0 ? "+" : ""}
                    {h.points} XP
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section aria-labelledby="medalhas" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="medalhas" className="text-xl font-semibold text-white">
            Medalhas e conquistas
          </h2>
          <Link href="/defesa-planetaria/conquistas" className="text-sm text-star-400 underline underline-offset-2">
            Ver galeria completa
          </Link>
        </div>
        {unlocked.length === 0 ? (
          <Panel className="text-sm text-brand-100">
            Nenhuma conquista ainda. A primeira vem com o treinamento inicial.
          </Panel>
        ) : (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {unlocked.map((a) => (
              <li key={a.id}>
                <Badge name={a.name} description={a.description} icon={a.icon} unlockedAt={a.unlockedAt} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="certificados" className="space-y-3">
          <h2 id="certificados" className="text-xl font-semibold text-white">
            Certificados disponíveis
          </h2>
          <Panel className="text-sm text-brand-100">
            {certs.length ? `Você tem ${certs.length} certificado(s).` : "Nenhum certificado ainda."}{" "}
            <Link href="/defesa-planetaria/certificados" className="text-star-400 underline underline-offset-2">
              Meus certificados
            </Link>
          </Panel>
        </section>
        {rankingOn ? (
          <section aria-labelledby="ranking" className="space-y-3">
            <h2 id="ranking" className="text-xl font-semibold text-white">
              Ranking
            </h2>
            <Panel className="space-y-3 text-sm text-brand-100">
              <p>
                {actor.ageBand && actor.ageBand !== "adult"
                  ? "Contas de menores de idade aparecem no ranking como “Participante reservado”."
                  : showInRanking
                    ? "Você aparece no ranking com seu nome de exibição."
                    : "Você aparece no ranking como “Participante reservado”."}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/defesa-planetaria/ranking" className="text-star-400 underline underline-offset-2">
                  <Icon name="star" className="mr-1 inline h-4 w-4" />
                  Ver ranking
                </Link>
                {!actor.ageBand || actor.ageBand === "adult" ? (
                  <DarkAction
                    action={rankingPreferenceAction}
                    fields={{ show: showInRanking ? "0" : "1" }}
                    label={showInRanking ? "Não mostrar meu nome" : "Mostrar meu nome"}
                    variant="ghost"
                  />
                ) : null}
              </div>
            </Panel>
          </section>
        ) : null}
      </div>
    </div>
  );
}
