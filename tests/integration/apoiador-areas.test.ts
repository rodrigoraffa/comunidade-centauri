/**
 * Áreas exclusivas do Membro Apoiador (D-039, PR D): fórum exclusivo, Makers e cursos exclusivos.
 * O bloqueio é do servidor; aqui cada regra é testada também para o acesso negado.
 */
import { afterAll, describe, expect, it } from "vitest";
import { SimulatedPaymentProvider } from "@/adapters/payments";
import { MemoryStorage } from "@/adapters/storage/memory";
import { affiliations, forumCategories, plans, platformRoles } from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import { createOffering, getOfferingPage, publishOffering, register } from "@/modules/courses";
import { createPublicForum, createTopic, getTopic, listPublicForums, loadForumContext } from "@/modules/forums";
import {
  confirmUpload,
  createMaterial,
  downloadLink,
  getMaterialPage,
  prepareUpload,
  setMaterialStatus,
} from "@/modules/library";
import { ANONYMOUS, ForbiddenError } from "@/modules/permissions";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

const DAY = 86_400_000;
const storage = new MemoryStorage();
const provider = new SimulatedPaymentProvider();
const customer = { name: "", email: "teste@exemplo.test" };
const pdf = new TextEncoder().encode("%PDF-1.7\nprojeto de teste");

async function userWith(role?: "centauri_admin" | "moderator") {
  const id = await createAuthUser(db);
  if (role) await db.insert(platformRoles).values({ userId: id, role });
  return loadActor(db, id);
}

/** Membro Apoiador aprovado (filiação do Instagram ativa) ou suspenso. */
async function supporter(status: "active" | "suspended" = "active") {
  const approver = await userWith("centauri_admin");
  const [plan] = await db
    .insert(plans)
    .values({
      modality: "individual",
      name: `Apoiador ${Math.random().toString(36).slice(2, 7)}`,
      priceCents: 0,
      durationMonths: 1,
      channel: "instagram",
      grantsSupporterArea: true,
      grantsExclusiveMaterials: true,
      status: "active",
      approvedAt: new Date(),
    })
    .returning();
  const userId = await createAuthUser(db);
  const now = Date.now();
  await db.insert(affiliations).values({
    planId: plan!.id,
    modality: "individual",
    holderUserId: userId,
    source: "instagram",
    status,
    startsAt: new Date(now - DAY),
    reviewDueAt: new Date(now + 30 * DAY),
    endsAt: new Date(now + 37 * DAY),
    approvedBy: approver.userId,
    validatedAt: new Date(now - DAY),
    ...(status === "suspended"
      ? { suspendedAt: new Date(), suspendedBy: approver.userId, suspensionReason: "teste" }
      : {}),
  });
  return loadActor(db, userId);
}

describe("fórum exclusivo", () => {
  it("só apoiador lê e publica; moderação lê; gratuito, suspenso e visitante não", async () => {
    const admin = await userWith("centauri_admin");
    const [cat] = await db.select().from(forumCategories).limit(1);
    const forum = await createPublicForum(db, admin, {
      name: `Exclusivo ${Date.now()}`,
      categoryId: cat!.id,
      exclusive: true,
    });
    expect((await listPublicForums(db)).find((f) => f.id === forum.id)?.audience).toBe("supporters");

    const member = await supporter();
    const topic = await createTopic(db, member, { forumId: forum.id, title: "Só apoiadores", body: "Olá!" });
    expect((await getTopic(db, member, topic.id))?.topic.title).toBe("Só apoiadores");

    const free = await userWith();
    const suspended = await supporter("suspended");
    for (const actor of [free, suspended, ANONYMOUS]) {
      const ctx = await loadForumContext(db, actor, forum.id);
      expect(ctx?.exclusive).toBe(true);
      expect(ctx?.canRead).toBe(false);
      expect(await getTopic(db, actor, topic.id)).toBeNull();
    }
    await expect(createTopic(db, free, { forumId: forum.id, title: "Tentativa", body: "x" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    const moderator = await userWith("moderator");
    expect((await loadForumContext(db, moderator, forum.id))?.canRead).toBe(true);
  });

  it("fórum comum continua aberto a quem tem conta", async () => {
    const admin = await userWith("centauri_admin");
    const [cat] = await db.select().from(forumCategories).limit(1);
    const forum = await createPublicForum(db, admin, { name: `Comum ${Date.now()}`, categoryId: cat!.id });
    const ctx = await loadForumContext(db, await userWith(), forum.id);
    expect(ctx?.exclusive).toBe(false);
    expect(ctx?.canRead).toBe(true);
  });
});

describe("Centauri Makers", () => {
  it("passo a passo e arquivos só para apoiador; quem não é vê o resumo", async () => {
    const admin = await userWith("centauri_admin");
    const m = await createMaterial(db, admin, {
      kind: "maker",
      title: `Foguete de água ${Date.now()}`,
      summary: "Projeto de foguete com garrafa PET.",
      body: "1. Corte a garrafa...",
      billOfMaterials: "Garrafa PET\nBomba de ar",
      authorCredit: "Clube Centauri",
      license: "CC BY 4.0",
      access: "registered",
    });
    const prep = await prepareUpload(db, storage, admin, { materialId: m.id, fileName: "molde.pdf", size: pdf.length });
    storage.put(prep.path, pdf);
    const file = await confirmUpload(db, storage, admin, {
      materialId: m.id,
      path: prep.path,
      originalName: "molde.pdf",
    });
    await setMaterialStatus(db, admin, { id: m.id, status: "published" });
    const slug = (await getMaterialPage(db, admin, m.slug))!.material.slug;

    const free = await userWith();
    const page = await getMaterialPage(db, free, slug);
    expect(page?.locked).toBe(true);
    expect(page?.material.summary).toMatch(/garrafa PET/);
    expect(page?.material.body).toBeNull();
    expect(page?.material.billOfMaterials).toBeNull();
    expect(page?.files).toHaveLength(0);
    expect(page?.can.download).toBe(false);
    await expect(downloadLink(db, storage, free, file.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(downloadLink(db, storage, await supporter("suspended"), file.id)).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    const member = await supporter();
    const full = await getMaterialPage(db, member, slug);
    expect(full?.locked).toBe(false);
    expect(full?.material.body).toMatch(/Corte a garrafa/);
    expect(full?.files).toHaveLength(1);
    expect(await downloadLink(db, storage, member, file.id)).toMatch(/^memory:\/\/download\//);
    // A administração continua vendo tudo.
    expect((await getMaterialPage(db, admin, slug))?.locked).toBe(false);
  });
});

describe("cursos exclusivos", () => {
  it("vitrine aberta; inscrição só para apoiador", async () => {
    const admin = await userWith("centauri_admin");
    const start = new Date(Date.now() + 10 * DAY);
    const local = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 16);
    const o = await createOffering(db, admin, {
      kind: "event",
      title: `Observação exclusiva ${Math.random().toString(36).slice(2, 7)}`,
      summary: "Observação guiada para Membros Apoiadores.",
      format: "online",
      startsAt: local(start),
      endsAt: local(new Date(start.getTime() + 2 * 3600_000)),
      workloadHours: 2,
      price: "0",
      exclusive: true,
    });
    await publishOffering(db, admin, o.id);

    const free = await userWith();
    expect((await getOfferingPage(db, free, o.slug)).supportersOnly).toBe(true);
    expect((await getOfferingPage(db, ANONYMOUS, o.slug)).supportersOnly).toBe(true);
    await expect(register(db, provider, free, { offeringId: o.id }, customer)).rejects.toBeInstanceOf(ForbiddenError);

    const member = await supporter();
    expect((await getOfferingPage(db, member, o.slug)).supportersOnly).toBe(false);
    const r = await register(db, provider, member, { offeringId: o.id }, customer);
    expect(r.registrationId).toBeTruthy();
  });
});
