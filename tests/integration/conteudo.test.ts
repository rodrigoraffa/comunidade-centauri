import { readFileSync } from "node:fs";
import { and, eq, inArray, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contentItems, platformRoles } from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import {
  curateContent,
  importBlogArchive,
  importBlogArchiveNow,
  importFeed,
  importNow,
  listContent,
  listContentPage,
} from "@/modules/content";
import { ANONYMOUS, ForbiddenError } from "@/modules/permissions";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
const xml = readFileSync(new URL("../fixtures/podcast.xml", import.meta.url), "utf8");
const fetcher = async () => xml;
const GUIDS = ["fixture-ep12", "fixture-ep11"];

const ARCHIVE = "https://arquivo.test/post/";

beforeAll(async () => {
  await db.delete(contentItems).where(inArray(contentItems.guid, GUIDS));
  await db.delete(contentItems).where(like(contentItems.link, `${ARCHIVE}%`));
});
afterAll(close);

describe("importação do CentauriCast", () => {
  it("importa, não duplica e respeita correções da administração", async () => {
    const first = await importFeed(db, fetcher, "podcast", "https://exemplo.test/rss");
    expect(first).toMatchObject({ ok: true, itemsNew: 2, itemsUpdated: 0 });
    const second = await importFeed(db, fetcher, "podcast", "https://exemplo.test/rss");
    expect(second).toMatchObject({ ok: true, itemsNew: 0, itemsUpdated: 2 });

    const adminId = await createAuthUser(db);
    await db.insert(platformRoles).values({ userId: adminId, role: "centauri_admin" });
    const admin = await loadActor(db, adminId);
    const [ep] = await db.select().from(contentItems).where(eq(contentItems.guid, "fixture-ep12"));
    await curateContent(db, admin, { id: ep!.id, title: "Episódio 12: buracos negros", featured: true });
    await importFeed(db, fetcher, "podcast", "https://exemplo.test/rss");
    const [after] = await db.select().from(contentItems).where(eq(contentItems.id, ep!.id));
    expect(after?.title).toBe("Episódio 12: buracos negros");
    expect(after?.durationSeconds).toBe(3930);

    await curateContent(db, admin, { id: ep!.id, hidden: true });
    const visible = await listContent(db, "podcast");
    expect(visible.map((v) => v.guid)).not.toContain("fixture-ep12");
  });

  it("falha do feed fica registrada sem quebrar", async () => {
    const r = await importFeed(db, async () => "<html>fora do ar</html>", "blog", "https://exemplo.test/rss");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/inválido/);
  });

  it("só a administração importa e faz curadoria", async () => {
    await expect(importNow(db, fetcher, ANONYMOUS, [])).rejects.toBeInstanceOf(ForbiddenError);
    const user = await loadActor(db, await createAuthUser(db));
    const [ep] = await db.select().from(contentItems).where(eq(contentItems.guid, "fixture-ep11"));
    await expect(curateContent(db, user, { id: ep!.id, hidden: true })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

const sitemapXml = (n: number) =>
  `<urlset>${Array.from(
    { length: n },
    (_, i) => `<url><loc>${ARCHIVE}artigo-${i}</loc><lastmod>2025-0${(i % 9) + 1}-01</lastmod></url>`,
  ).join("")}</urlset>`;
const headFor = (url: string) =>
  url.endsWith("artigo-3")
    ? "<html>sem metadados</html>"
    : `<meta property="og:title" content="Artigo ${url.split("-").pop()} sobre estrelas"><meta property="og:description" content="Resumo"><meta property="article:published_time" content="2025-01-0${(Number(url.split("-").pop()) % 9) + 1}T12:00:00Z">`;

describe("arquivo completo do blog", () => {
  it("importa em lotes, não duplica e conta o que falta", async () => {
    const fetchers = { sitemap: async () => sitemapXml(7), page: async (u: string) => headFor(u) };
    const first = await importBlogArchive(db, fetchers, "https://arquivo.test/s.xml", { maxPages: 4 });
    expect(first).toMatchObject({ ok: true, itemsNew: 3, failed: 1, remaining: 4 });
    const second = await importBlogArchive(db, fetchers, "https://arquivo.test/s.xml", { maxPages: 50 });
    expect(second).toMatchObject({ ok: true, itemsNew: 3, failed: 1, remaining: 1 });
    const rows = await db
      .select()
      .from(contentItems)
      .where(like(contentItems.link, `${ARCHIVE}%`));
    expect(rows).toHaveLength(6);
    expect(new Set(rows.map((r) => r.link)).size).toBe(6);
  });

  it("o feed reaproveita o artigo já trazido pelo mapa do site", async () => {
    const link = `${ARCHIVE}artigo-0`;
    const feed = `<rss><channel><item><title>Artigo 0 sobre estrelas</title><link>${link}</link><guid>wix-id-0</guid><pubDate>Wed, 01 Jan 2025 12:00:00 GMT</pubDate></item></channel></rss>`;
    const r = await importFeed(db, async () => feed, "blog", "https://arquivo.test/feed");
    expect(r).toMatchObject({ ok: true, itemsNew: 0, itemsUpdated: 1 });
    const rows = await db
      .select()
      .from(contentItems)
      .where(and(eq(contentItems.source, "blog"), eq(contentItems.link, link)));
    expect(rows.map((x) => x.guid)).toEqual(["wix-id-0"]);
  });

  it("lista paginada com busca e só a administração pede lote", async () => {
    const page = await listContentPage(db, { source: "blog", q: "sobre estrelas", pageSize: 4 });
    expect(page.total).toBeGreaterThanOrEqual(6);
    expect(page.items).toHaveLength(4);
    expect(page.pages).toBeGreaterThanOrEqual(2);
    const page2 = await listContentPage(db, { source: "blog", q: "sobre estrelas", pageSize: 4, page: 2 });
    expect(page2.items.map((i) => i.id)).not.toContain(page.items[0]!.id);
    await expect(
      importBlogArchiveNow(db, { sitemap: async () => "", page: async () => "" }, ANONYMOUS, "https://x.test"),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("mapa do site fora do ar fica registrado sem quebrar", async () => {
    const r = await importBlogArchive(
      db,
      { sitemap: async () => "<html>fora do ar</html>", page: async () => "" },
      "https://arquivo.test/s.xml",
    );
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/inválido/);
  });
});
