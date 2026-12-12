import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import {
  isResourceLevel,
  isResourceSection,
  listResourceCategories,
  listResources,
  RESOURCE_FORMAT_LABELS,
  RESOURCE_LEVEL_LABELS,
  RESOURCE_SECTIONS,
} from "@/modules/library";
import { ResourceArt } from "./art";

export const metadata: Metadata = { title: "Recursos digitais — Biblioteca Centauri" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

/** Recursos digitais e conteúdos do Clube: links externos curados, com busca e filtros (funciona sem JavaScript). */
export default async function ResourcesPage({ searchParams }: PageProps<"/biblioteca/recursos">) {
  const sp = await searchParams;
  const sectionParam = one(sp.secao);
  // Os conteúdos do Clube (blog completo, CentauriCast e cursos) ganharam página própria.
  if (sectionParam === "club") redirect("/conteudos");
  const section = isResourceSection(sectionParam) ? sectionParam : "digital";
  const levelParam = one(sp.nivel);
  const level = isResourceLevel(levelParam) ? levelParam : undefined;
  const q = one(sp.q).slice(0, 100);
  const category = one(sp.categoria).slice(0, 80);

  const db = getDb();
  const [categories, { total, groups }] = await Promise.all([
    listResourceCategories(db, section),
    listResources(db, { section, q: q || undefined, category: category || undefined, level }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm">
          <Link href="/biblioteca" className="text-brand-700 hover:underline">
            ← Biblioteca Centauri
          </Link>
        </p>
        <h1 className="text-2xl font-bold">{RESOURCE_SECTIONS[section]}</h1>
        <p className="text-slate-700">
          {section === "digital"
            ? "Ferramentas, plataformas e materiais gratuitos selecionados pelo Clube para astronomia e astronáutica."
            : "Artigos, episódios e cursos do Clube de Astronomia Centauri publicados em outros canais."}
        </p>
      </div>

      <nav aria-label="Seções" className="flex flex-wrap gap-2">
        {Object.entries(RESOURCE_SECTIONS).map(([key, label]) => (
          <Link
            key={key}
            href={key === "club" ? "/conteudos" : `/biblioteca/recursos?secao=${key}`}
            aria-current={key === section ? "page" : undefined}
            className={key === section ? "btn-primary" : "btn-secondary"}
          >
            {label}
          </Link>
        ))}
      </nav>

      <form
        role="search"
        action="/biblioteca/recursos"
        className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
      >
        <input type="hidden" name="secao" value={section} />
        <div className="space-y-1 lg:col-span-2">
          <label htmlFor="q" className="block text-sm font-medium">
            Buscar por nome, descrição ou instituição
          </label>
          <input id="q" name="q" defaultValue={q} maxLength={100} className="input" />
        </div>
        <div className="space-y-1">
          <label htmlFor="categoria" className="block text-sm font-medium">
            Categoria
          </label>
          <select id="categoria" name="categoria" defaultValue={category} className="input">
            <option value="">Todas</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        {section === "digital" ? (
          <div className="space-y-1">
            <label htmlFor="nivel" className="block text-sm font-medium">
              Nível
            </label>
            <select id="nivel" name="nivel" defaultValue={level ?? ""} className="input">
              <option value="">Todos</option>
              {Object.entries(RESOURCE_LEVEL_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <button type="submit" className="btn-primary sm:col-span-2 lg:col-span-4 lg:justify-self-start">
          Filtrar
        </button>
      </form>

      <p className="text-sm text-slate-700" aria-live="polite">
        {total === 1 ? "1 item encontrado" : `${total} itens encontrados`}
      </p>

      {groups.length === 0 ? (
        <p className="card text-slate-700">Nenhum item encontrado.</p>
      ) : (
        groups.map((g) => (
          <section key={g.slug} aria-labelledby={`cat-${g.slug}`} className="space-y-3">
            <h2 id={`cat-${g.slug}`} className="text-xl font-semibold">
              {g.name} <span className="text-sm font-normal text-slate-600">({g.items.length})</span>
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.items.map((r) => (
                <li key={r.id} className="card lift flex flex-col gap-2 overflow-hidden">
                  <ResourceArt category={g.slug} seed={r.title} />
                  <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                    {r.format ? RESOURCE_FORMAT_LABELS[r.format] : "Grátis"}
                    {r.featured ? " · Destaque" : ""}
                  </p>
                  <h3 className="text-lg font-semibold">{r.title}</h3>
                  {r.institution ? <p className="text-sm text-slate-600">{r.institution}</p> : null}
                  <p className="text-sm text-slate-700">{r.summary}</p>
                  <p className="mt-auto text-xs text-slate-600">
                    {[r.level ? RESOURCE_LEVEL_LABELS[r.level] : null, r.languages, r.durationLabel]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="btn-secondary self-start">
                    Acessar<span className="sr-only">: {r.title} (abre em nova aba)</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
