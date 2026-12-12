import { and, count, desc, eq, ilike, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { FeedFetcher } from "@/adapters/feeds";
import type { Db } from "@/lib/db";
import { contentImportRuns, contentItems } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { authorize, type Actor } from "@/modules/permissions";
import { parseFeed } from "./rss";
import { parseArticleHead, parseSitemap } from "./sitemap";

export { htmlToText, parseFeed } from "./rss";
export { blogSitemapUrl, parseArticleHead, parseSitemap, readMetaTags } from "./sitemap";

export type ContentSource = "blog" | "podcast";
export const SOURCE_LABELS: Record<ContentSource, string> = { blog: "Blog do Clube", podcast: "CentauriCast" };

export interface ImportResult {
  source: ContentSource;
  ok: boolean;
  itemsNew: number;
  itemsUpdated: number;
  error?: string;
}

/**
 * Importa um feed: insere itens novos e atualiza os existentes (por guid).
 * Itens com metadados corrigidos pela administração não são sobrescritos.
 * Cada execução fica registrada em content_import_runs.
 */
export async function importFeed(
  db: Db,
  fetcher: FeedFetcher,
  source: ContentSource,
  url: string,
): Promise<ImportResult> {
  const [run] = await db.insert(contentImportRuns).values({ source }).returning({ id: contentImportRuns.id });
  try {
    const items = parseFeed(await fetcher(url));
    let itemsNew = 0;
    let itemsUpdated = 0;
    await db.transaction(async (tx) => {
      for (const it of items) {
        // O arquivo do blog (mapa do site) guarda o artigo pelo endereço; quando o feed traz o mesmo
        // artigo com o id do Wix, reaproveitamos a linha em vez de duplicar.
        const [byLink] = await tx
          .select({ id: contentItems.id })
          .from(contentItems)
          .where(and(eq(contentItems.source, source), eq(contentItems.link, it.link), ne(contentItems.guid, it.guid)))
          .limit(1);
        if (byLink) {
          const [byGuid] = await tx
            .select({ id: contentItems.id })
            .from(contentItems)
            .where(and(eq(contentItems.source, source), eq(contentItems.guid, it.guid)))
            .limit(1);
          if (!byGuid) await tx.update(contentItems).set({ guid: it.guid }).where(eq(contentItems.id, byLink.id));
        }
        const [row] = await tx
          .insert(contentItems)
          .values({ source, ...it })
          .onConflictDoUpdate({
            target: [contentItems.source, contentItems.guid],
            set: {
              title: sql`case when ${contentItems.editedByAdmin} then ${contentItems.title} else excluded.title end`,
              summary: sql`case when ${contentItems.editedByAdmin} then ${contentItems.summary} else excluded.summary end`,
              imageUrl: sql`case when ${contentItems.editedByAdmin} then ${contentItems.imageUrl} else excluded.image_url end`,
              link: sql`excluded.link`,
              audioUrl: sql`excluded.audio_url`,
              durationSeconds: sql`excluded.duration_seconds`,
              publishedAt: sql`excluded.published_at`,
            },
          })
          .returning({ inserted: sql<boolean>`(xmax = 0)` });
        if (row?.inserted) itemsNew++;
        else itemsUpdated++;
      }
    });
    await db
      .update(contentImportRuns)
      .set({ finishedAt: new Date(), ok: true, itemsNew, itemsUpdated })
      .where(eq(contentImportRuns.id, run!.id));
    return { source, ok: true, itemsNew, itemsUpdated };
  } catch (e) {
    const error = (e instanceof Error ? e.message : String(e)).slice(0, 1000);
    await db
      .update(contentImportRuns)
      .set({ finishedAt: new Date(), ok: false, error })
      .where(eq(contentImportRuns.id, run!.id));
    return { source, ok: false, itemsNew: 0, itemsUpdated: 0, error };
  }
}

export interface ArchiveResult {
  ok: boolean;
  itemsNew: number;
  failed: number;
  /** Artigos do mapa do site que ainda não estão na plataforma. */
  remaining: number;
  error?: string;
}

/**
 * Importa, em lotes, os artigos do blog que o feed não traz (o feed do Wix só tem os 20 mais recentes).
 * Lê o mapa do site, separa os endereços que ainda não estão na plataforma (mais recentes primeiro)
 * e lê os metadados de até `maxPages` artigos por vez. Repetir até `remaining` chegar a zero.
 */
export async function importBlogArchive(
  db: Db,
  fetchers: { sitemap: FeedFetcher; page: FeedFetcher },
  sitemapUrl: string,
  opts: { maxPages?: number; concurrency?: number } = {},
): Promise<ArchiveResult> {
  const maxPages = Math.min(Math.max(opts.maxPages ?? 60, 1), 200);
  const concurrency = Math.min(Math.max(opts.concurrency ?? 6, 1), 10);
  const [run] = await db.insert(contentImportRuns).values({ source: "blog" }).returning({ id: contentImportRuns.id });
  try {
    const entries = parseSitemap(await fetchers.sitemap(sitemapUrl));
    const known = new Set(
      (await db.select({ link: contentItems.link }).from(contentItems).where(eq(contentItems.source, "blog"))).map(
        (r) => r.link,
      ),
    );
    const pending = entries
      .filter((e) => !known.has(e.url))
      .sort((a, b) => (b.lastmod?.getTime() ?? 0) - (a.lastmod?.getTime() ?? 0));
    const batch = pending.slice(0, maxPages);
    const items: NonNullable<ReturnType<typeof parseArticleHead>>[] = [];
    let failed = 0;
    for (let i = 0; i < batch.length; i += concurrency) {
      const slice = batch.slice(i, i + concurrency);
      const heads = await Promise.allSettled(slice.map((e) => fetchers.page(e.url)));
      heads.forEach((h, j) => {
        const item = h.status === "fulfilled" ? parseArticleHead(h.value, slice[j]!) : null;
        if (item) items.push(item);
        else failed++;
      });
    }
    let itemsNew = 0;
    if (items.length > 0) {
      const inserted = await db
        .insert(contentItems)
        .values(items.map((it) => ({ source: "blog" as const, ...it })))
        .onConflictDoNothing()
        .returning({ id: contentItems.id });
      itemsNew = inserted.length;
    }
    const error = failed > 0 ? `${failed} artigo(s) não puderam ser lidos; nova tentativa na próxima rodada.` : null;
    await db
      .update(contentImportRuns)
      .set({ finishedAt: new Date(), ok: true, itemsNew, error })
      .where(eq(contentImportRuns.id, run!.id));
    return { ok: true, itemsNew, failed, remaining: Math.max(pending.length - itemsNew, 0) };
  } catch (e) {
    const error = (e instanceof Error ? e.message : String(e)).slice(0, 1000);
    await db
      .update(contentImportRuns)
      .set({ finishedAt: new Date(), ok: false, error })
      .where(eq(contentImportRuns.id, run!.id));
    return { ok: false, itemsNew: 0, failed: 0, remaining: 0, error };
  }
}

/** Lote do arquivo do blog pedido pela administração (botão no painel). */
export async function importBlogArchiveNow(
  db: Db,
  fetchers: { sitemap: FeedFetcher; page: FeedFetcher },
  actor: Actor,
  sitemapUrl: string,
) {
  authorize(actor, "content.manage");
  const result = await importBlogArchive(db, fetchers, sitemapUrl, { maxPages: 50 });
  await recordAudit(db, {
    actorId: actor.userId,
    action: "content.import",
    details: { archive: true, ok: result.ok, new: result.itemsNew, remaining: result.remaining },
  });
  return result;
}

/** Fontes configuradas (endereços vêm de variáveis de ambiente). */
export function configuredSources(env: { BLOG_FEED_URL?: string; PODCAST_FEED_URL?: string }) {
  const list: { source: ContentSource; url: string }[] = [];
  if (env.BLOG_FEED_URL) list.push({ source: "blog", url: env.BLOG_FEED_URL });
  if (env.PODCAST_FEED_URL) list.push({ source: "podcast", url: env.PODCAST_FEED_URL });
  return list;
}

/** Importação pedida pela administração (botão "Importar agora"). */
export async function importNow(
  db: Db,
  fetcher: FeedFetcher,
  actor: Actor,
  sources: { source: ContentSource; url: string }[],
) {
  authorize(actor, "content.manage");
  const results = [];
  for (const s of sources) results.push(await importFeed(db, fetcher, s.source, s.url));
  await recordAudit(db, {
    actorId: actor.userId,
    action: "content.import",
    details: { results: results.map((r) => ({ source: r.source, ok: r.ok, new: r.itemsNew })) },
  });
  return results;
}

// ---------------------------------------------------------------------------
// Consulta pública e curadoria
// ---------------------------------------------------------------------------

export async function listContent(
  db: Db,
  source: ContentSource,
  opts: { limit?: number; featuredOnly?: boolean } = {},
) {
  const filters = [eq(contentItems.source, source), eq(contentItems.hidden, false)];
  if (opts.featuredOnly) filters.push(eq(contentItems.featured, true));
  return db
    .select()
    .from(contentItems)
    .where(and(...filters))
    .orderBy(desc(contentItems.featured), desc(contentItems.publishedAt))
    .limit(Math.min(opts.limit ?? 50, 200));
}

export const CONTENT_PAGE_SIZE = 24;

function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Lista completa e paginada (página "Conteúdos do Clube"): blog, CentauriCast ou os dois,
 * com busca por título e resumo. Mais recentes primeiro.
 */
export async function listContentPage(
  db: Db,
  opts: { source?: ContentSource; q?: string; page?: number; pageSize?: number } = {},
) {
  const pageSize = Math.min(Math.max(opts.pageSize ?? CONTENT_PAGE_SIZE, 1), 100);
  const page = Math.max(Math.floor(opts.page ?? 1), 1);
  const filters: SQL[] = [eq(contentItems.hidden, false)];
  if (opts.source) filters.push(eq(contentItems.source, opts.source));
  const q = opts.q?.trim().slice(0, 100);
  if (q) {
    const p = `%${escapeLike(q)}%`;
    filters.push(or(ilike(contentItems.title, p), ilike(contentItems.summary, p))!);
  }
  const where = and(...filters);
  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(contentItems)
      .where(where)
      .orderBy(desc(contentItems.publishedAt), desc(contentItems.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ n: count() }).from(contentItems).where(where),
  ]);
  const total = totalRow?.n ?? 0;
  return { items, total, page, pageSize, pages: Math.max(Math.ceil(total / pageSize), 1) };
}

/** Quantidade de itens visíveis por fonte (rótulos das abas). */
export async function countContentBySource(db: Db): Promise<Record<ContentSource, number>> {
  const rows = await db
    .select({ source: contentItems.source, n: count() })
    .from(contentItems)
    .where(eq(contentItems.hidden, false))
    .groupBy(contentItems.source);
  const out: Record<ContentSource, number> = { blog: 0, podcast: 0 };
  for (const r of rows) out[r.source] = r.n;
  return out;
}

export async function listContentForAdmin(db: Db, actor: Actor, source: ContentSource, q?: string) {
  authorize(actor, "content.manage");
  const filters: SQL[] = [eq(contentItems.source, source)];
  const term = q?.trim().slice(0, 100);
  if (term) filters.push(ilike(contentItems.title, `%${escapeLike(term)}%`));
  return db
    .select()
    .from(contentItems)
    .where(and(...filters))
    .orderBy(desc(contentItems.publishedAt))
    .limit(200);
}

export async function recentImportRuns(db: Db, actor: Actor) {
  authorize(actor, "content.manage");
  return db.select().from(contentImportRuns).orderBy(desc(contentImportRuns.id)).limit(10);
}

const curateSchema = z.object({
  id: z.string().uuid(),
  hidden: z.boolean().optional(),
  featured: z.boolean().optional(),
  title: z.string().trim().min(1).max(300).optional(),
  summary: z.string().trim().max(2000).optional(),
});

/** Ocultar, destacar ou corrigir título/resumo (a correção não é sobrescrita na próxima importação). */
export async function curateContent(db: Db, actor: Actor, input: z.input<typeof curateSchema>) {
  authorize(actor, "content.manage");
  const data = parseInput(curateSchema, input);
  const edits = data.title !== undefined || data.summary !== undefined;
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(contentItems)
      .set({
        ...(data.hidden !== undefined ? { hidden: data.hidden } : {}),
        ...(data.featured !== undefined ? { featured: data.featured } : {}),
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.summary !== undefined ? { summary: data.summary || null } : {}),
        ...(edits ? { editedByAdmin: true } : {}),
      })
      .where(eq(contentItems.id, data.id))
      .returning({ id: contentItems.id });
    if (updated.length === 0) throw new DomainError("not_found", "Conteúdo não encontrado.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "content.curate",
      targetType: "content_item",
      targetId: data.id,
      details: { hidden: data.hidden, featured: data.featured, edited: edits },
    });
  });
}
