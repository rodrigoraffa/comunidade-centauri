import type { Metadata } from "next";
import { Icon } from "@/components/icons";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { listPublishedVideos } from "@/modules/planetary-defense";
import { completeVideoAction } from "../actions";
import { DarkAction } from "../_components/dark-action";
import { Panel, SectionTitle } from "../_components/ui";
import { YoutubePlayer } from "../_components/youtube-player";

export const metadata: Metadata = { title: "Central de Treinamento" };
export const dynamic = "force-dynamic";

export default async function TrainingPage() {
  const actor = await requireUser("/defesa-planetaria/treinamento");
  const videos = await listPublishedVideos(getDb(), actor.userId);
  const done = videos.filter((v) => v.completed).length;
  return (
    <div className="space-y-8">
      <SectionTitle level={1} id="t" eyebrow="Formação" title="Central de Treinamento" icon="play">
        <p>
          Assista aos vídeos na ordem e marque cada um como concluído para registrar seu progresso no programa.
          {videos.length ? ` Você concluiu ${done} de ${videos.length}.` : ""}
        </p>
      </SectionTitle>
      {videos.length === 0 ? <Panel className="text-brand-100">Nenhum vídeo publicado ainda.</Panel> : null}
      <ol className="grid gap-6 lg:grid-cols-2">
        {videos.map((v, i) => (
          <li key={v.id}>
            <Panel className="flex h-full flex-col gap-4">
              {v.youtubeId ? (
                <YoutubePlayer id={v.youtubeId} title={v.title} />
              ) : (
                <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed border-white/20 bg-space-950/60 text-center text-sm text-brand-200">
                  <span>
                    <Icon name="play" className="mx-auto mb-2 h-10 w-10 text-brand-200" />
                    Vídeo em preparação
                  </span>
                </div>
              )}
              <div className="space-y-1">
                <p className="font-mono text-xs uppercase tracking-widest text-star-400">
                  Vídeo {String(i + 1).padStart(2, "0")}
                </p>
                <h2 className="text-lg font-semibold text-white">{v.title}</h2>
                {v.description ? <p className="text-sm text-brand-100">{v.description}</p> : null}
              </div>
              <div className="mt-auto">
                {v.completed ? (
                  <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300">
                    <Icon name="check" className="h-4 w-4" /> Concluído
                  </p>
                ) : v.youtubeId ? (
                  <DarkAction action={completeVideoAction} fields={{ videoId: v.id }} label="Marcar como concluído" />
                ) : null}
              </div>
            </Panel>
          </li>
        ))}
      </ol>
    </div>
  );
}
