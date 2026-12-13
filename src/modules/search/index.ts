import { and, asc, desc, eq, inArray, isNull, ne, or, sql, type SQL, type AnyColumn } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { asteroidCampaigns, contentItems, forums, materials, offerings, organizations, topics } from "@/lib/db/schema";
import { canSeeModerationQueue } from "@/modules/moderation";
import { can, type Actor, type AudienceLevel } from "@/modules/permissions";
import { searchPages } from "./pages";
import { escapeLike, FOLD_FROM, FOLD_TO, queryTerms } from "./text";

export { SITE_PAGES, searchPages, visiblePages, type SitePage } from "./pages";
export { fold, MAX_QUERY, MIN_QUERY, queryTerms, scoreText } from "./text";

/**
 * Busca do site inteiro (D-049). Sem serviço pago e sem extensão nova no banco: as páginas vêm de
 * uma lista no código e o resto de consultas `LIKE` sem acento nas tabelas que já existem.
 *
 * Só aparece o que a pessoa já poderia ver navegando:
 * - organizações ativas e públicas; materiais publicados (o catálogo é público, o download não);
 * - cursos e eventos publicados ou encerrados; campanhas publicadas da Defesa Planetária;
 * - textos e episódios não ocultos, respeitando o nível de acesso (`audience.view`);
 * - fóruns e tópicos só para quem entrou (D-035), e só da plataforma: fórum privado de organização
 *   fica fora da busca; fórum exclusivo só para quem pode lê-lo (`forum.exclusive.read`);
 *   tópicos ocultos ou apagados nunca aparecem.
 */
export type SearchGroup = "pages" | "courses" | "library" | "content" | "planetary" | "forums" | "organizations";

export const GROUP_LABELS: Record<SearchGroup, string> = {
  pages: "Páginas",
  courses: "Cursos e eventos",
  library: "Biblioteca e Makers",
  content: "Blog e CentauriCast",
  planetary: "Defesa Planetária",
  forums: "Fóruns",
  organizations: "Organizações",
};

export interface SearchResult {
  group: SearchGroup;
  title: string;
  href: string;
  subtitle: string | null;
  /** Link para fora do site (blog e podcast originais). */
  external: boolean;
  /** Visitante: a página pede login. */
  requiresLogin: boolean;
}

export interface SearchResponse {
  query: string;
  results: SearchResult[];
}

const foldSql = (col: AnyColumn | SQL) => sql`translate(lower(${col}), ${FOLD_FROM}, ${FOLD_TO})`;

/** Cada palavra precisa aparecer em alguma das colunas. */
function matchAll(terms: readonly string[], cols: readonly (AnyColumn | SQL)[]): SQL {
  return and(
    ...terms.map((t) => {
      const p = `%${escapeLike(t)}%`;
      return or(...cols.map((c) => sql`${foldSql(c)} like ${p}`))!;
    }),
  )!;
}

/** Título começando pela busca vem antes; depois título contendo; depois o resto. */
function titleRank(terms: readonly string[], title: AnyColumn): SQL {
  const first = `${escapeLike(terms[0]!)}%`;
  const all = `%${escapeLike(terms.join(" "))}%`;
  return sql`case when ${foldSql(title)} like ${first} then 0 when ${foldSql(title)} like ${all} then 1 else 2 end`;
}

function trimSummary(s: string | null | undefined, max = 110): string | null {
  if (!s) return null;
  const clean = s.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean || null;
}

const MATERIAL_KIND = { library: "Biblioteca", maker: "Makers" } as const;
const OFFERING_KIND = { course: "Curso", event: "Evento" } as const;
const CONTENT_SOURCE = { blog: "Blog do Clube", podcast: "CentauriCast" } as const;

export async function searchSite(
  db: Db,
  actor: Actor,
  rawQuery: string,
  opts: { perGroup?: number } = {},
): Promise<SearchResponse> {
  const query = rawQuery.trim().slice(0, 80);
  const terms = queryTerms(query);
  if (terms.length === 0) return { query, results: [] };
  const limit = Math.min(Math.max(opts.perGroup ?? 5, 1), 30);
  const loggedIn = Boolean(actor.userId);

  const pageResults: SearchResult[] = searchPages(
    terms,
    { loggedIn, admin: can(actor, "admin.panel.access"), moderator: loggedIn && canSeeModerationQueue(actor) },
    limit,
  ).map((p) => ({
    group: "pages",
    title: p.title,
    href: p.href,
    subtitle: p.description,
    external: false,
    requiresLogin: !loggedIn && p.audience === "account",
  }));

  const levels = (["public", "registered", "supporters"] as const satisfies readonly AudienceLevel[]).filter((level) =>
    can(actor, "audience.view", { kind: "audience", level }),
  );
  const readExclusiveForums = loggedIn && can(actor, "forum.exclusive.read", { kind: "forum", organization: null });

  const [orgs, mats, offs, content, campaigns, forumRows, topicRows] = await Promise.all([
    db
      .select({ name: organizations.name, slug: organizations.slug, area: organizations.area })
      .from(organizations)
      .where(
        and(
          eq(organizations.status, "active"),
          eq(organizations.visibility, "public"),
          isNull(organizations.deletedAt),
          matchAll(terms, [organizations.name, organizations.area]),
        ),
      )
      .orderBy(titleRank(terms, organizations.name), asc(organizations.name))
      .limit(limit),
    db
      .select({ title: materials.title, slug: materials.slug, kind: materials.kind, summary: materials.summary })
      .from(materials)
      .where(
        and(
          eq(materials.status, "published"),
          matchAll(terms, [materials.title, materials.summary, sql`array_to_string(${materials.tags}, ' ')`]),
        ),
      )
      .orderBy(titleRank(terms, materials.title), desc(materials.featured), desc(materials.publishedAt))
      .limit(limit),
    db
      .select({ title: offerings.title, slug: offerings.slug, kind: offerings.kind, summary: offerings.summary })
      .from(offerings)
      .where(
        and(
          inArray(offerings.status, ["published", "finished"]),
          matchAll(terms, [offerings.title, offerings.summary]),
        ),
      )
      .orderBy(titleRank(terms, offerings.title), sql`${offerings.status} = 'published' desc`, desc(offerings.startsAt))
      .limit(limit),
    levels.length === 0
      ? Promise.resolve([])
      : db
          .select({
            title: contentItems.title,
            link: contentItems.link,
            source: contentItems.source,
            summary: contentItems.summary,
          })
          .from(contentItems)
          .where(
            and(
              eq(contentItems.hidden, false),
              inArray(contentItems.audience, levels),
              matchAll(terms, [contentItems.title, contentItems.summary]),
            ),
          )
          .orderBy(titleRank(terms, contentItems.title), desc(contentItems.publishedAt))
          .limit(limit),
    db
      .select({ title: asteroidCampaigns.title, slug: asteroidCampaigns.slug, summary: asteroidCampaigns.summary })
      .from(asteroidCampaigns)
      .where(
        and(
          eq(asteroidCampaigns.published, true),
          matchAll(terms, [asteroidCampaigns.title, asteroidCampaigns.summary]),
        ),
      )
      .orderBy(titleRank(terms, asteroidCampaigns.title), desc(asteroidCampaigns.startsOn))
      .limit(limit),
    !loggedIn
      ? Promise.resolve([])
      : db
          .select({ id: forums.id, name: forums.name, description: forums.description, audience: forums.audience })
          .from(forums)
          .where(
            and(
              isNull(forums.organizationId),
              isNull(forums.archivedAt),
              readExclusiveForums ? undefined : ne(forums.audience, "supporters"),
              matchAll(terms, [forums.name, forums.description]),
            ),
          )
          .orderBy(titleRank(terms, forums.name), asc(forums.name))
          .limit(limit),
    !loggedIn
      ? Promise.resolve([])
      : db
          .select({ id: topics.id, title: topics.title, forumName: forums.name })
          .from(topics)
          .innerJoin(forums, eq(forums.id, topics.forumId))
          .where(
            and(
              isNull(topics.deletedAt),
              isNull(topics.hiddenAt),
              isNull(forums.organizationId),
              isNull(forums.archivedAt),
              readExclusiveForums ? undefined : ne(forums.audience, "supporters"),
              matchAll(terms, [topics.title]),
            ),
          )
          .orderBy(titleRank(terms, topics.title), desc(topics.lastPostAt))
          .limit(limit),
  ]);

  const results: SearchResult[] = [
    ...pageResults,
    ...offs.map((o) => ({
      group: "courses" as const,
      title: o.title,
      href: `/cursos/${o.slug}`,
      subtitle: [OFFERING_KIND[o.kind], trimSummary(o.summary)].filter(Boolean).join(" · "),
      external: false,
      requiresLogin: false,
    })),
    ...mats.map((m) => ({
      group: "library" as const,
      title: m.title,
      href: `/biblioteca/${m.slug}`,
      subtitle: [MATERIAL_KIND[m.kind], trimSummary(m.summary)].filter(Boolean).join(" · "),
      external: false,
      requiresLogin: false,
    })),
    ...content.map((c) => ({
      group: "content" as const,
      title: c.title,
      href: c.link,
      subtitle: [CONTENT_SOURCE[c.source], trimSummary(c.summary)].filter(Boolean).join(" · "),
      external: true,
      requiresLogin: false,
    })),
    ...campaigns.map((c) => ({
      group: "planetary" as const,
      title: c.title,
      href: `/defesa-planetaria/campanhas/${c.slug}`,
      subtitle: trimSummary(c.summary) ?? "Campanha de busca por asteroides",
      external: false,
      requiresLogin: false,
    })),
    ...forumRows.map((f) => ({
      group: "forums" as const,
      title: f.name,
      href: `/forum/${f.id}`,
      subtitle: [f.audience === "supporters" ? "Fórum exclusivo" : "Fórum", trimSummary(f.description)]
        .filter(Boolean)
        .join(" · "),
      external: false,
      requiresLogin: false,
    })),
    ...topicRows.map((t) => ({
      group: "forums" as const,
      title: t.title,
      href: `/forum/t/${t.id}`,
      subtitle: `Tópico em ${t.forumName}`,
      external: false,
      requiresLogin: false,
    })),
    ...orgs.map((o) => ({
      group: "organizations" as const,
      title: o.name,
      href: `/o/${o.slug}`,
      subtitle: trimSummary(o.area),
      external: false,
      requiresLogin: false,
    })),
  ];
  return { query, results };
}
