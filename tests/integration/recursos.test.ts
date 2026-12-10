import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { digitalResources } from "@/lib/db/schema";
import { listResourceCategories, listResources } from "@/modules/library";
import { createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

describe("recursos digitais (dados migrados da Base44)", () => {
  it("traz as 25 categorias e os 140 recursos, na ordem da curadoria", async () => {
    const categories = await listResourceCategories(db, "digital");
    expect(categories).toHaveLength(25);
    expect(categories[0]?.name).toBe("Simuladores astronômicos e planetários");

    const all = await listResources(db, { section: "digital" });
    expect(all.total).toBe(140);
    expect(all.groups).toHaveLength(25);
    expect(all.groups[0]?.items[0]?.title).toBe("Stellarium");
  });

  it("traz os 4 conteúdos do Clube", async () => {
    const club = await listResources(db, { section: "club" });
    expect(club.total).toBe(4);
    expect(club.groups.flatMap((g) => g.items.map((i) => i.format)).sort()).toEqual([
      "article",
      "article",
      "course",
      "podcast",
    ]);
  });

  it("filtra por nível, categoria e busca (inclusive pela instituição)", async () => {
    const basic = await listResources(db, { section: "digital", level: "basic" });
    expect(basic.total).toBeGreaterThan(0);
    expect(basic.groups.every((g) => g.items.every((i) => i.level === "basic"))).toBe(true);

    const olympiads = await listResources(db, { section: "digital", category: "olimpiadas" });
    expect(olympiads.total).toBe(5);

    const byInstitution = await listResources(db, { section: "digital", q: "UFSCar" });
    expect(byInstitution.groups.flatMap((g) => g.items.map((i) => i.title))).toContain("RELEA");

    const wildcard = await listResources(db, { section: "digital", q: "%" });
    expect(wildcard.total).toBe(0);
  });

  it("não mostra recursos ocultos", async () => {
    const [row] = await db
      .select({ id: digitalResources.id })
      .from(digitalResources)
      .where(eq(digitalResources.title, "GMAT"));
    expect(row).toBeDefined();
    await db.update(digitalResources).set({ hidden: true }).where(eq(digitalResources.id, row!.id));
    try {
      const found = await listResources(db, { section: "digital", q: "GMAT" });
      expect(found.total).toBe(0);
    } finally {
      await db.update(digitalResources).set({ hidden: false }).where(eq(digitalResources.id, row!.id));
    }
  });
});
