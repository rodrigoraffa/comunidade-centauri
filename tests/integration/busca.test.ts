/**
 * Busca do site (D-049): cada tipo de resultado só aparece para quem já poderia vê-lo navegando.
 * Os dados usam uma palavra única ("zircao" + sufixo) para não colidir com outros testes.
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  asteroidCampaigns,
  contentItems,
  forums,
  materials,
  offerings,
  organizations,
  platformRoles,
  topics,
} from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import { ANONYMOUS, type Actor } from "@/modules/permissions";
import { searchSite } from "@/modules/search";
import { createAuthUser, createOrganization, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

const tag = `zircao${Math.random().toString(36).slice(2, 7)}`;
const Tag = `Zircão${tag.slice(6)}`;
let member: Actor;
let supporter: Actor;
let admin: Actor;

const titles = (r: { results: { title: string }[] }) => r.results.map((x) => x.title);

beforeAll(async () => {
  member = await loadActor(db, await createAuthUser(db));
  // Direito calculado de Membro Apoiador (D-039); a busca só consulta a política.
  supporter = {
    ...(await loadActor(db, await createAuthUser(db))),
    entitlements: { supporter: true, exclusiveMaterials: true },
  };
  const adminId = await createAuthUser(db);
  await db.insert(platformRoles).values({ userId: adminId, role: "centauri_admin" });
  admin = await loadActor(db, adminId);

  const publicOrg = await createOrganization(db, { type: "independent_group", name: `Grupo ${Tag} Público` });
  const hiddenOrg = await createOrganization(db, { type: "independent_group", name: `Grupo ${Tag} Oculto` });
  await db.update(organizations).set({ status: "active", visibility: "public" }).where(eq(organizations.id, publicOrg));
  await db
    .update(organizations)
    .set({ status: "active", visibility: "private" })
    .where(eq(organizations.id, hiddenOrg));

  const material = (title: string, status: "published" | "draft", kind: "library" | "maker" = "library") => ({
    kind,
    slug: `${tag}-${randomUUID().slice(0, 6)}`,
    title,
    summary: "Resumo de teste",
    authorCredit: "Clube",
    license: "CC BY 4.0",
    status,
    publishedAt: status === "published" ? new Date() : null,
  });
  await db
    .insert(materials)
    .values([
      material(`Apostila ${Tag} publicada`, "published"),
      material(`Projeto ${Tag} maker`, "published", "maker"),
      material(`Rascunho ${Tag}`, "draft"),
    ]);

  const now = Date.now();
  const offering = (title: string, status: "published" | "draft") => ({
    kind: "course" as const,
    slug: `${tag}-${randomUUID().slice(0, 6)}`,
    title,
    summary: "Curso de teste",
    format: "online" as const,
    startsAt: new Date(now + 86_400_000),
    endsAt: new Date(now + 2 * 86_400_000),
    status,
  });
  await db
    .insert(offerings)
    .values([offering(`Curso ${Tag} aberto`, "published"), offering(`Curso ${Tag} rascunho`, "draft")]);

  const item = (title: string, audience: "public" | "registered" | "supporters", hidden = false) => ({
    source: "blog" as const,
    guid: `${tag}-${randomUUID()}`,
    title,
    link: `https://exemplo.test/${randomUUID()}`,
    publishedAt: new Date(),
    audience,
    hidden,
  });
  await db
    .insert(contentItems)
    .values([
      item(`Texto ${Tag} público`, "public"),
      item(`Texto ${Tag} cadastrados`, "registered"),
      item(`Texto ${Tag} apoiadores`, "supporters"),
      item(`Texto ${Tag} oculto`, "public", true),
    ]);

  await db.insert(asteroidCampaigns).values([
    {
      slug: `${tag}-pub`,
      year: 2026,
      title: `Campanha ${Tag} publicada`,
      startsOn: "2026-01-01",
      endsOn: "2026-02-01",
      published: true,
    },
    {
      slug: `${tag}-rasc`,
      year: 2026,
      title: `Campanha ${Tag} rascunho`,
      startsOn: "2026-01-01",
      endsOn: "2026-02-01",
      published: false,
    },
  ]);

  const [open, exclusive, privateForum] = await db
    .insert(forums)
    .values([
      { name: `Fórum ${Tag} aberto`, access: "organization", audience: "registered" },
      { name: `Fórum ${Tag} exclusivo`, access: "organization", audience: "supporters" },
      { name: `Fórum ${Tag} privado`, organizationId: publicOrg, access: "organization" },
    ])
    .returning();
  await db.insert(topics).values([
    { forumId: open!.id, title: `Tópico ${Tag} aberto` },
    { forumId: open!.id, title: `Tópico ${Tag} oculto`, hiddenAt: new Date() },
    { forumId: open!.id, title: `Tópico ${Tag} apagado`, deletedAt: new Date() },
    { forumId: exclusive!.id, title: `Tópico ${Tag} exclusivo` },
    { forumId: privateForum!.id, title: `Tópico ${Tag} privado` },
  ]);
});

describe("busca do site: visitante", () => {
  it("vê só o que é público", async () => {
    const found = titles(await searchSite(db, ANONYMOUS, tag, { perGroup: 20 }));
    expect(found).toEqual(
      expect.arrayContaining([
        `Grupo ${Tag} Público`,
        `Apostila ${Tag} publicada`,
        `Projeto ${Tag} maker`,
        `Curso ${Tag} aberto`,
        `Texto ${Tag} público`,
        `Campanha ${Tag} publicada`,
      ]),
    );
    for (const hidden of [
      `Grupo ${Tag} Oculto`,
      `Rascunho ${Tag}`,
      `Curso ${Tag} rascunho`,
      `Texto ${Tag} cadastrados`,
      `Texto ${Tag} apoiadores`,
      `Texto ${Tag} oculto`,
      `Campanha ${Tag} rascunho`,
    ]) {
      expect(found).not.toContain(hidden);
    }
    // Fóruns e tópicos exigem conta (D-035).
    expect(found.some((t) => t.startsWith("Fórum") || t.startsWith("Tópico"))).toBe(false);
  });

  it("ignora acentos e maiúsculas", async () => {
    const found = titles(await searchSite(db, ANONYMOUS, `GRUPO ${Tag.toUpperCase()}`));
    expect(found).toContain(`Grupo ${Tag} Público`);
  });

  it("busca curta ou só símbolos não consulta nada", async () => {
    expect((await searchSite(db, ANONYMOUS, "a")).results).toHaveLength(0);
    expect((await searchSite(db, ANONYMOUS, "%%_")).results).toHaveLength(0);
  });
});

describe("busca do site: quem entrou", () => {
  it("cadastrado vê fórum e tópico abertos, nunca exclusivo, privado, oculto ou apagado", async () => {
    const found = titles(await searchSite(db, member, tag, { perGroup: 20 }));
    expect(found).toEqual(
      expect.arrayContaining([`Fórum ${Tag} aberto`, `Tópico ${Tag} aberto`, `Texto ${Tag} cadastrados`]),
    );
    for (const hidden of [
      `Fórum ${Tag} exclusivo`,
      `Tópico ${Tag} exclusivo`,
      `Fórum ${Tag} privado`,
      `Tópico ${Tag} privado`,
      `Tópico ${Tag} oculto`,
      `Tópico ${Tag} apagado`,
      `Texto ${Tag} apoiadores`,
    ]) {
      expect(found).not.toContain(hidden);
    }
  });

  it("Membro Apoiador vê o fórum e o texto exclusivos, mas não o fórum privado da organização", async () => {
    const found = titles(await searchSite(db, supporter, tag, { perGroup: 20 }));
    expect(found).toEqual(
      expect.arrayContaining([`Fórum ${Tag} exclusivo`, `Tópico ${Tag} exclusivo`, `Texto ${Tag} apoiadores`]),
    );
    expect(found).not.toContain(`Tópico ${Tag} privado`);
  });

  it("páginas de administração só aparecem para a administração", async () => {
    const hrefs = async (a: Actor) => (await searchSite(db, a, "painel administrativo")).results.map((r) => r.href);
    expect(await hrefs(member)).not.toContain("/admin");
    expect(await hrefs(ANONYMOUS)).not.toContain("/admin");
    expect(await hrefs(admin)).toContain("/admin");
  });
});
