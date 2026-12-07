import type { Metadata } from "next";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { listContentForAdmin, recentImportRuns, SOURCE_LABELS, type ContentSource } from "@/modules/content";
import { curateContentAction, importNowAction } from "./actions";

export const metadata: Metadata = { title: "Blog e CentauriCast" };

const fmt = (d: Date) =>
  d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function AdminContentPage({ searchParams }: PageProps<"/admin/conteudo">) {
  const actor = await requireAdmin("content.manage");
  const source: ContentSource = (await searchParams).fonte === "blog" ? "blog" : "podcast";
  const db = getDb();
  const [items, runs] = await Promise.all([listContentForAdmin(db, actor, source), recentImportRuns(db, actor)]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Blog e CentauriCast</h1>
        <InlineAction action={importNowAction} fields={{}} label="Importar agora" variant="primary" />
      </div>
      <p className="text-sm text-slate-700">
        A importação automática roda uma vez por dia. Títulos e resumos corrigidos aqui não são sobrescritos.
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
