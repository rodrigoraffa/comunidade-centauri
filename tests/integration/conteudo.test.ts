import { readFileSync } from "node:fs";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { contentItems, platformRoles } from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import { curateContent, importFeed, importNow, listContent } from "@/modules/content";
import { ANONYMOUS, ForbiddenError } from "@/modules/permissions";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
const xml = readFileSync(new URL("../fixtures/podcast.xml", import.meta.url), "utf8");
const fetcher = async () => xml;
const GUIDS = ["fixture-ep12", "fixture-ep11"];

beforeAll(async () => {
  await db.delete(contentItems).where(inArray(contentItems.guid, GUIDS));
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
