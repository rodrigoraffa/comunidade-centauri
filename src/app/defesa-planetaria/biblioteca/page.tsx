import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { getDb } from "@/lib/db";
import { formatBytes } from "@/lib/format";
import { requireUser } from "@/modules/accounts/session";
import {
  formatLabel,
  imageUrl,
  LEVEL_LABELS,
  listPublishedResources,
  listResourceCategories,
} from "@/modules/planetary-defense";
import { completeResourceAction } from "../actions";
import { DarkAction } from "../_components/dark-action";
import { Panel, SectionTitle } from "../_components/ui";

export const metadata: Metadata = { title: "Biblioteca do Pesquisador" };
export const dynamic = "force-dynamic";

const LEVEL_STYLE = {
  basic: "border-emerald-400/50 text-emerald-200",
  intermediate: "border-sky-300/50 text-sky-200",
  advanced: "border-star-400/60 text-star-400",
} as const;

export default async function ResearcherLibraryPage({ searchParams }: PageProps<"/defesa-planetaria/biblioteca">) {
  const actor = await requireUser("/defesa-planetaria/biblioteca");
  const sp = await searchParams;
  const categoryId = typeof sp.categoria === "string" ? sp.categoria : undefined;
  const level = typeof sp.nivel === "string" ? sp.nivel : undefined;
  const db = getDb();
  const [categories, list] = await Promise.all([
    listResourceCategories(db),
    listPublishedResources(db, actor.userId, { categoryId, level }),
  ]);
  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-sm ${active ? "border-star-400 bg-star-400 font-semibold text-brand-900" : "border-white/15 text-brand-100 hover:bg-white/10"}`;
  const href = (c?: string, l?: string) => {
    const q = new URLSearchParams();
    if (c) q.set("categoria", c);
    if (l) q.set("nivel", l);
    const s = q.toString();
    return `/defesa-planetaria/biblioteca${s ? `?${s}` : ""}`;
  };
  return (
    <div className="space-y-8">
      <SectionTitle level={1} id="t" eyebrow="Formação" title="Biblioteca do Pesquisador" icon="book">
        <p>Materiais do Clube Centauri e conteúdos de apoio às campanhas, organizados por categoria e nível.</p>
      </SectionTitle>
      <nav aria-label="Filtros" className="space-y-2">
        <ul className="flex flex-wrap gap-2">
          <li>
            <Link
              href={href(undefined, level)}
              className={chip(!categoryId)}
              aria-current={!categoryId ? "page" : undefined}
            >
              Todas as categorias
            </Link>
          </li>
          {categories.map((c) => (
            <li key={c.id}>
              <Link
                href={href(c.id, level)}
                className={chip(categoryId === c.id)}
                aria-current={categoryId === c.id ? "page" : undefined}
              >
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
        <ul className="flex flex-wrap gap-2">
          <li>
            <Link href={href(categoryId)} className={chip(!level)} aria-current={!level ? "page" : undefined}>
              Todos os níveis
            </Link>
          </li>
          {(Object.keys(LEVEL_LABELS) as (keyof typeof LEVEL_LABELS)[]).map((l) => (
            <li key={l}>
              <Link
                href={href(categoryId, l)}
                className={chip(level === l)}
                aria-current={level === l ? "page" : undefined}
              >
                {LEVEL_LABELS[l]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {list.length === 0 ? (
        <Panel className="text-brand-100">Nenhum material publicado com esses filtros.</Panel>
      ) : null}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map(({ resource: r, categoryName, campaignTitle, accessed, completed }) => {
          const cover = imageUrl(r.coverPath);
          return (
            <li key={r.id}>
              <article className="flex h-full flex-col overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
                <div className="flex aspect-[16/9] items-center justify-center bg-gradient-to-br from-brand-800 to-space-950">
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element -- capa do painel, servida pelo servidor
                    <img src={cover} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Icon name="book" className="h-12 w-12 text-brand-200" />
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`rounded-full border px-2 py-0.5 font-semibold ${LEVEL_STYLE[r.level]}`}>
                      {LEVEL_LABELS[r.level]}
                    </span>
                    <span className="text-brand-200">{categoryName}</span>
                  </div>
                  <h2 className="font-semibold text-white">{r.title}</h2>
                  {r.description ? <p className="text-sm text-brand-100">{r.description}</p> : null}
                  <p className="text-xs text-brand-200">
                    {formatLabel(r)}
                    {r.sizeBytes ? ` · ${formatBytes(r.sizeBytes)}` : ""}
                    {r.publishedAt
                      ? ` · publicado em ${r.publishedAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`
                      : ""}
                    {campaignTitle ? ` · ${campaignTitle}` : ""}
                  </p>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                    <a
                      href={`/defesa-planetaria/biblioteca/${r.id}`}
                      target={r.kind === "link" ? "_blank" : undefined}
                      rel={r.kind === "link" ? "noopener noreferrer" : undefined}
                      className="inline-flex items-center gap-1.5 rounded-md bg-star-400 px-3 py-1.5 text-sm font-semibold uppercase text-brand-900 hover:bg-star-500"
                    >
                      <Icon name={r.kind === "link" ? "external" : "download"} className="h-4 w-4" />
                      {r.kind === "link" ? "Abrir link" : "Download"}
                      {r.kind === "link" ? <span className="sr-only">(abre em nova aba)</span> : null}
                    </a>
                    {completed ? (
                      <span className="inline-flex items-center gap-1 text-sm text-emerald-300">
                        <Icon name="check" className="h-4 w-4" /> Concluído
                      </span>
                    ) : accessed ? (
                      <DarkAction
                        action={completeResourceAction}
                        fields={{ resourceId: r.id }}
                        label="Marcar como estudado"
                        variant="ghost"
                      />
                    ) : null}
                  </div>
                </div>
              </article>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
