import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { formatDuration } from "@/lib/format";
import { listContent } from "@/modules/content";

// Lido do banco a cada visita: a importação diária precisa aparecer sem novo build.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "CentauriCast" };

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long" });

export default async function PodcastPage() {
  const episodes = await listContent(getDb(), "podcast");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">CentauriCast</h1>
        <p className="text-slate-700">O podcast do Clube Centauri. O áudio toca direto da plataforma do podcast.</p>
      </div>
      {episodes.length === 0 ? (
        <p className="card text-slate-700">Nenhum episódio importado ainda.</p>
      ) : (
        <ol className="space-y-4">
          {episodes.map((e) => (
            <li key={e.id} className="card flex flex-col gap-3 sm:flex-row">
              {e.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- capa externa do podcast
                <img src={e.imageUrl} alt="" className="h-24 w-24 shrink-0 rounded-lg object-cover" loading="lazy" />
              ) : null}
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-xs text-slate-600">
                  {fmt(e.publishedAt)}
                  {e.durationSeconds ? ` · ${formatDuration(e.durationSeconds)}` : ""}
                </p>
                <h2 className="font-semibold">{e.title}</h2>
                {e.summary ? <p className="line-clamp-3 text-sm text-slate-700">{e.summary}</p> : null}
                {e.audioUrl ? (
                  <audio controls preload="none" src={e.audioUrl} className="w-full" aria-label={`Ouvir: ${e.title}`} />
                ) : null}
                <a href={e.link} className="link text-sm" rel="noopener">
                  Abrir na plataforma do podcast<span className="sr-only">: {e.title}</span>
                </a>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
