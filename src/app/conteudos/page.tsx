import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { formatDuration } from "@/lib/format";
import { countContentBySource, listContentPage, SOURCE_LABELS, type ContentSource } from "@/modules/content";
import { listResources, RESOURCE_FORMAT_LABELS } from "@/modules/library";

// Lido do banco a cada visita: a importação diária precisa aparecer sem novo build.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Conteúdos do Clube" };

const TABS = {
  tudo: "Tudo",
  blog: "Blog",
  podcast: "CentauriCast",
  cursos: "Cursos e outros",
} as const;
type Tab = keyof typeof TABS;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");
const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long" });

function href(tab: Tab, q: string, page = 1) {
  const p = new URLSearchParams();
  if (tab !== "tudo") p.set("tipo", tab);
  if (q) p.set("q", q);
  if (page > 1) p.set("pagina", String(page));
  const s = p.toString();
  return s ? `/conteudos?${s}` : "/conteudos";
}

/**
 * Conteúdos do Clube em um só lugar: todos os artigos do blog, todos os episódios do
 * CentauriCast e os cursos e materiais do Clube cadastrados na Biblioteca.
 * Busca e paginação funcionam sem JavaScript. Exige conta (D-035/D-040).
 */
export default async function ContentHubPage({ searchParams }: PageProps<"/conteudos">) {
  const sp = await searchParams;
  const tipo = one(sp.tipo);
  const tab: Tab = tipo in TABS ? (tipo as Tab) : "tudo";
  const q = one(sp.q).slice(0, 100);
  const page = Math.max(parseInt(one(sp.pagina), 10) || 1, 1);
  const db = getDb();

  const source: ContentSource | undefined = tab === "blog" || tab === "podcast" ? tab : undefined;
  const [counts, list, resources] = await Promise.all([
    countContentBySource(db),
    tab === "cursos" ? null : listContentPage(db, { source, q, page }),
    tab === "cursos" ? listResources(db, { section: "club", q: q || undefined }) : null,
  ]);
  const extras = (resources?.groups ?? [])
    .flatMap((g) => g.items)
    .filter((r) => r.format !== "article" && r.format !== "podcast");

  const tabCount: Partial<Record<Tab, number>> = {
    tudo: counts.blog + counts.podcast,
    blog: counts.blog,
    podcast: counts.podcast,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Conteúdos do Clube</h1>
        <p className="text-slate-700">
          Tudo o que o Clube de Astronomia Centauri publica: os artigos do blog, os episódios do CentauriCast e os
          cursos do Clube. Os artigos completos abrem no site do Clube; os episódios tocam aqui mesmo.
        </p>
      </div>

      <nav aria-label="Tipo de conteúdo" className="flex flex-wrap gap-2">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Link
            key={t}
            href={href(t, q)}
            aria-current={t === tab ? "page" : undefined}
            className={t === tab ? "btn-primary" : "btn-secondary"}
          >
            {TABS[t]}
            {tabCount[t] !== undefined ? <span className="ml-1 opacity-80">({tabCount[t]})</span> : null}
          </Link>
        ))}
      </nav>

      <form role="search" action="/conteudos" className="card flex flex-wrap items-end gap-3">
        {tab !== "tudo" ? <input type="hidden" name="tipo" value={tab} /> : null}
        <div className="min-w-0 flex-1 space-y-1">
          <label htmlFor="q" className="block text-sm font-medium">
            Buscar por título ou assunto
          </label>
          <input id="q" name="q" defaultValue={q} maxLength={100} className="input" />
        </div>
        <button type="submit" className="btn-primary">
          Buscar
        </button>
      </form>

      {list ? (
        <>
          <p className="text-sm text-slate-700" aria-live="polite">
            {list.total === 1 ? "1 item encontrado" : `${list.total} itens encontrados`}
            {list.pages > 1 ? ` · página ${list.page} de ${list.pages}` : ""}
          </p>
          {list.items.length === 0 ? (
            <p className="card text-slate-700">
              {q ? "Nada encontrado para essa busca." : "Nenhum conteúdo importado ainda."}
            </p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.items.map((it) => (
                <li key={it.id} className="card flex flex-col gap-2 overflow-hidden p-0">
                  {it.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- imagem externa do site do Clube ou do podcast
                    <img src={it.imageUrl} alt="" className="aspect-video w-full object-cover" loading="lazy" />
                  ) : null}
                  <div className="flex flex-1 flex-col gap-2 p-5 pt-3">
                    <p className="text-xs text-slate-600">
                      <span className="font-semibold uppercase tracking-wide text-brand-700">
                        {SOURCE_LABELS[it.source]}
                      </span>{" "}
                      · {fmt(it.publishedAt)}
                      {it.durationSeconds ? ` · ${formatDuration(it.durationSeconds)}` : ""}
                    </p>
                    <h2 className="text-lg font-semibold">
                      <a href={it.link} className="hover:underline" rel="noopener">
                        {it.title}
                      </a>
                    </h2>
                    {it.summary ? <p className="line-clamp-4 text-sm text-slate-700">{it.summary}</p> : null}
                    {it.audioUrl ? (
                      <audio
                        controls
                        preload="none"
                        src={it.audioUrl}
                        className="mt-auto w-full"
                        aria-label={`Ouvir: ${it.title}`}
                      />
                    ) : null}
                    <a href={it.link} className="link mt-auto text-sm" rel="noopener">
                      {it.source === "blog" ? "Ler no site do Clube" : "Abrir na plataforma do podcast"}
                      <span className="sr-only">: {it.title}</span>
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {list.pages > 1 ? (
            <nav aria-label="Páginas" className="flex flex-wrap items-center justify-center gap-2">
              {list.page > 1 ? (
                <Link href={href(tab, q, list.page - 1)} className="btn-secondary" rel="prev">
                  ← Anteriores
                </Link>
              ) : null}
              <span className="text-sm text-slate-700">
                Página {list.page} de {list.pages}
              </span>
              {list.page < list.pages ? (
                <Link href={href(tab, q, list.page + 1)} className="btn-secondary" rel="next">
                  Próximos →
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      ) : (
        <>
          {extras.length === 0 ? (
            <p className="card text-slate-700">Nenhum curso ou material cadastrado ainda.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {extras.map((r) => (
                <li key={r.id} className="card flex flex-col gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                    {r.format ? RESOURCE_FORMAT_LABELS[r.format] : r.categoryName}
                  </p>
                  <h2 className="text-lg font-semibold">{r.title}</h2>
                  <p className="text-sm text-slate-700">{r.summary}</p>
                  {r.durationLabel ? <p className="text-xs text-slate-600">{r.durationLabel}</p> : null}
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary mt-auto self-start"
                  >
                    Acessar<span className="sr-only">: {r.title} (abre em nova aba)</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-slate-700">
            Veja também os{" "}
            <Link href="/cursos" className="link">
              cursos e eventos da Comunidade
            </Link>
            .
          </p>
        </>
      )}
    </div>
  );
}
