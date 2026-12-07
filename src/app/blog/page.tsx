import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { listContent } from "@/modules/content";

// Lido do banco a cada visita: a importação diária precisa aparecer sem novo build.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Blog do Clube Centauri" };

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long" });

export default async function BlogPage() {
  const items = await listContent(getDb(), "blog");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Blog do Clube Centauri</h1>
        <p className="text-slate-700">
          Artigos publicados no site do Clube. Os textos completos ficam no site original.
        </p>
      </div>
      {items.length === 0 ? (
        <p className="card text-slate-700">Nenhum artigo importado ainda.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((p) => (
            <li key={p.id} className="card flex flex-col gap-2 overflow-hidden p-0">
              {p.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- imagem externa do site do Clube
                <img src={p.imageUrl} alt="" className="aspect-video w-full object-cover" loading="lazy" />
              ) : null}
              <div className="flex flex-1 flex-col gap-2 p-5 pt-3">
                <p className="text-xs text-slate-600">{fmt(p.publishedAt)}</p>
                <h2 className="text-lg font-semibold">
                  <a href={p.link} className="hover:underline" rel="noopener">
                    {p.title}
                  </a>
                </h2>
                {p.summary ? <p className="line-clamp-4 text-sm text-slate-700">{p.summary}</p> : null}
                <a href={p.link} className="link mt-auto text-sm" rel="noopener">
                  Ler no site do Clube<span className="sr-only">: {p.title}</span>
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
