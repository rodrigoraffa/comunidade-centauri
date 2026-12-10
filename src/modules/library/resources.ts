import { and, asc, eq, ilike, or, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { digitalResources, resourceCategories } from "@/lib/db/schema";

/**
 * Recursos digitais da Biblioteca (D-031): links externos curados, públicos,
 * cadastrados pela equipe Centauri. Não há arquivo nem download pela plataforma.
 */

export const RESOURCE_SECTIONS = {
  digital: "Recursos digitais",
  club: "Conteúdos do Clube",
} as const;
export type ResourceSection = keyof typeof RESOURCE_SECTIONS;

export const RESOURCE_LEVEL_LABELS = {
  basic: "Básico",
  intermediate: "Intermediário",
  advanced: "Avançado",
} as const;
export type ResourceLevel = keyof typeof RESOURCE_LEVEL_LABELS;

export const RESOURCE_FORMAT_LABELS = {
  article: "Artigo",
  podcast: "Podcast",
  course: "Curso",
} as const;

export interface ResourceFilters {
  section: ResourceSection;
  q?: string;
  category?: string;
  level?: ResourceLevel;
}

export function isResourceSection(v: string): v is ResourceSection {
  return v in RESOURCE_SECTIONS;
}

export function isResourceLevel(v: string): v is ResourceLevel {
  return v in RESOURCE_LEVEL_LABELS;
}

function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function listResourceCategories(db: Db, section: ResourceSection) {
  return db
    .select({ id: resourceCategories.id, slug: resourceCategories.slug, name: resourceCategories.name })
    .from(resourceCategories)
    .where(eq(resourceCategories.section, section))
    .orderBy(asc(resourceCategories.position));
}

/** Recursos visíveis, agrupados por categoria na ordem definida pela equipe. */
export async function listResources(db: Db, f: ResourceFilters) {
  const filters: SQL[] = [eq(digitalResources.section, f.section), eq(digitalResources.hidden, false)];
  if (f.level) filters.push(eq(digitalResources.level, f.level));
  if (f.category) filters.push(eq(resourceCategories.slug, f.category));
  if (f.q) {
    const p = `%${escapeLike(f.q.slice(0, 100))}%`;
    filters.push(
      or(ilike(digitalResources.title, p), ilike(digitalResources.summary, p), ilike(digitalResources.institution, p))!,
    );
  }
  const rows = await db
    .select({
      id: digitalResources.id,
      title: digitalResources.title,
      institution: digitalResources.institution,
      summary: digitalResources.summary,
      url: digitalResources.url,
      level: digitalResources.level,
      languages: digitalResources.languages,
      format: digitalResources.format,
      durationLabel: digitalResources.durationLabel,
      featured: digitalResources.featured,
      categorySlug: resourceCategories.slug,
      categoryName: resourceCategories.name,
    })
    .from(digitalResources)
    .innerJoin(resourceCategories, eq(resourceCategories.id, digitalResources.categoryId))
    .where(and(...filters))
    .orderBy(asc(resourceCategories.position), asc(digitalResources.position), asc(digitalResources.title));

  const groups: { slug: string; name: string; items: typeof rows }[] = [];
  for (const r of rows) {
    const last = groups.at(-1);
    if (last && last.slug === r.categorySlug) last.items.push(r);
    else groups.push({ slug: r.categorySlug, name: r.categoryName, items: [r] });
  }
  return { total: rows.length, groups };
}
