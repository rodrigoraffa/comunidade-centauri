import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { ranking } from "@/modules/planetary-defense";
import { Panel, SectionTitle } from "../_components/ui";

export const metadata: Metadata = { title: "Ranking" };
export const dynamic = "force-dynamic";

export default async function RankingPage() {
  const actor = await requireUser("/defesa-planetaria/ranking");
  const data = await ranking(getDb(), actor);
  if (!data) notFound();
  return (
    <div className="space-y-8">
      <SectionTitle level={1} id="t" eyebrow="Gamificação" title="Ranking de participação" icon="star">
        <p>
          O ranking soma o XP de treinamento, atividades orientadas e participação validada. Ele valoriza aprendizagem,
          colaboração e constância, e não conta quantos asteroides cada um detectou.
        </p>
      </SectionTitle>
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="individual" className="space-y-3">
          <h2 id="individual" className="text-xl font-semibold text-white">
            Individual
          </h2>
          {data.individuals.length === 0 ? (
            <Panel className="text-brand-100">Ainda não há pontuação.</Panel>
          ) : (
            <ol className="divide-y divide-white/10 rounded-xl border border-white/10">
              {data.individuals.map((r) => (
                <li key={r.position} className={`flex items-center gap-3 px-3 py-2 ${r.isMe ? "bg-star-400/10" : ""}`}>
                  <span className="w-8 text-right font-mono text-brand-200">{r.position}º</span>
                  <span className="flex-1 text-white">
                    {r.name ?? <span className="italic text-brand-200">Participante reservado</span>}
                    {r.isMe ? <span className="ml-2 text-xs text-star-400">(você)</span> : null}
                  </span>
                  <span className="text-xs text-brand-200">{r.achievements} conquista(s)</span>
                  <span className="w-20 text-right font-mono font-semibold text-star-400">{r.xp} XP</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section aria-labelledby="equipes" className="space-y-3">
          <h2 id="equipes" className="text-xl font-semibold text-white">
            Por equipes
          </h2>
          {data.teams.length === 0 ? (
            <Panel className="text-brand-100">Ainda não há equipes com pontuação.</Panel>
          ) : (
            <ol className="divide-y divide-white/10 rounded-xl border border-white/10">
              {data.teams.map((t) => (
                <li key={t.teamId} className="flex items-center gap-3 px-3 py-2">
                  <span className="w-8 text-right font-mono text-brand-200">{t.position}º</span>
                  <span className="flex-1">
                    <span className="text-white">{t.name}</span>
                    <span className="block text-xs text-brand-200">
                      {t.campaignTitle} · {t.members} integrante(s)
                    </span>
                  </span>
                  <span className="w-20 text-right font-mono font-semibold text-star-400">{t.xp} XP</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
