import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { FeedFetcher } from "@/adapters/feeds";
import type { Db } from "@/lib/db";
import { contentImportRuns, contentItems } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { authorize, type Actor } from "@/modules/permissions";
import { parseFeed } from "./rss";

export { htmlToText, parseFeed } from "./rss";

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

export async function listContentForAdmin(db: Db, actor: Actor, source: ContentSource) {
  authorize(actor, "content.manage");
  return db
    .select()
    .from(contentItems)
    .where(eq(contentItems.source, source))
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
