import type { Metadata } from "next";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import {
  countContentBySource,
  listContentForAdmin,
  recentImportRuns,
  SOURCE_LABELS,
  type ContentSource,
} from "@/modules/content";
import { curateContentAction, importBlogArchiveAction, importNowAction } from "./actions";

export const metadata: Metadata = { title: "Blog e CentauriCast" };

// O lote do arquivo do blog lê dezenas de páginas do site do Clube.
export const maxDuration = 60;

const fmt = (d: Date) =>
  d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function AdminContentPage({ searchParams }: PageProps<"/admin/conteudo">) {
  const actor = await requireAdmin("content.manage");
  const sp = await searchParams;
  const source: ContentSource = sp.fonte === "blog" ? "blog" : "podcast";
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const db = getDb();
  const [items, runs, counts] = await Promise.all([
    listContentForAdmin(db, actor, source, q),
    recentImportRuns(db, actor),
    countContentBySource(db),
  ]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Blog e CentauriCast</h1>
        <div className="flex flex-wrap gap-2">
          <InlineAction action={importBlogArchiveAction} fields={{}} label="Importar arquivo do blog" />
          <InlineAction action={importNowAction} fields={{}} label="Importar agora" variant="primary" />
        </div>
      </div>
      <p className="text-sm text-slate-700">
        A importação automática roda uma vez por dia: feeds do blog e do CentauriCast e mais um lote de artigos antigos
        do blog (o feed do site só traz os 20 mais recentes). &ldquo;Importar arquivo do blog&rdquo; traz até 50 artigos
        antigos por clique. Títulos e resumos corrigidos aqui não são sobrescritos. Visíveis hoje: {counts.blog} artigos
        e {counts.podcast} episódios.
      </p>

      <section className="space-y-2" aria-labelledby="execucoes">
        <h2 id="execucoes" className="font-semibold">
          Últimas importações
        </h2>
        {runs.length === 0 ? (
          <p className="text-sm text-slate-700">Nenhuma ainda.</p>
        ) : (
          <ul className="text-sm">
            {runs.map((r) => (
              <li key={r.id}>
                {fmt(r.startedAt)} · {SOURCE_LABELS[r.source]} ·{" "}
                {r.ok ? `${r.itemsNew} novos, ${r.itemsUpdated} atualizados` : `falhou: ${r.error ?? "erro"}`}
              </li>
            ))}
          </ul>
        )}
      </section>

      <nav aria-label="Fonte" className="flex gap-2">
        {(["podcast", "blog"] as const).map((s) => (
          <a
            key={s}
            href={`/admin/conteudo?fonte=${s}`}
            aria-current={s === source ? "page" : undefined}
            className={s === source ? "btn-primary px-3 py-1.5" : "btn-secondary px-3 py-1.5"}
          >
            {SOURCE_LABELS[s]}
          </a>
        ))}
      </nav>

      <form role="search" action="/admin/conteudo" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="fonte" value={source} />
        <div className="space-y-1">
          <label htmlFor="q" className="block text-sm font-medium">
            Buscar pelo título
          </label>
          <input id="q" name="q" defaultValue={q} maxLength={100} className="input" />
        </div>
        <button type="submit" className="btn-secondary">
          Buscar
        </button>
      </form>

      <ul className="space-y-3">
        {items.map((it) => (
          <li key={it.id} className="card space-y-2">
            <p className="text-xs text-slate-600">
              {fmt(it.publishedAt)}
              {it.hidden ? " · oculto" : ""}
              {it.featured ? " · destaque" : ""}
              {it.editedByAdmin ? " · corrigido à mão" : ""}
            </p>
            <InlineAction
              action={curateContentAction}
              fields={{ id: it.id, field: "edit" }}
              label="Salvar correção"
              className="grid gap-2"
            >
              <label className="text-sm font-medium" htmlFor={`t-${it.id}`}>
                Título
              </label>
              <input id={`t-${it.id}`} name="title" defaultValue={it.title} maxLength={300} className="input" />
              <label className="text-sm font-medium" htmlFor={`s-${it.id}`}>
                Resumo
              </label>
              <textarea
                id={`s-${it.id}`}
                name="summary"
                defaultValue={it.summary ?? ""}
                maxLength={2000}
                rows={2}
                className="input"
              />
            </InlineAction>
            <div className="flex flex-wrap gap-2">
              <InlineAction
                action={curateContentAction}
                fields={{ id: it.id, field: "hidden", value: it.hidden ? "false" : "true" }}
                label={it.hidden ? "Mostrar" : "Ocultar"}
                variant={it.hidden ? "secondary" : "danger"}
              />
              <InlineAction
                action={curateContentAction}
                fields={{ id: it.id, field: "featured", value: it.featured ? "false" : "true" }}
                label={it.featured ? "Tirar destaque" : "Destacar na página inicial"}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
