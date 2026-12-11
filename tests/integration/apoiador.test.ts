/**
 * Membro Apoiador (D-039): regras do banco e cálculo do direito.
 * O fluxo de pedido e aprovação pelo painel vem no PR seguinte; aqui o banco
 * precisa recusar sozinho o que nunca pode acontecer.
 */
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { affiliationHistory, affiliations, instagramLinkRequests, plans, platformRoles } from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import { decide } from "@/modules/permissions";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

const DAY = 86_400_000;

async function admin() {
  const id = await createAuthUser(db);
  await db.insert(platformRoles).values({ userId: id, role: "centauri_admin" });
  return id;
}

async function instagramPlan() {
  const [p] = await db
    .insert(plans)
    .values({
      modality: "individual",
      name: `Membro Apoiador ${Math.random().toString(36).slice(2, 7)}`,
      priceCents: 0,
      durationMonths: 1,
      channel: "instagram",
      grantsSupporterArea: true,
      grantsExclusiveMaterials: true,
      status: "active",
      approvedAt: new Date(),
    })
    .returning();
  return p!;
}

async function approvedSupporter(extra: Partial<typeof affiliations.$inferInsert> = {}) {
  const plan = await instagramPlan();
  const userId = await createAuthUser(db);
  const approver = await admin();
  const now = Date.now();
  const [aff] = await db
    .insert(affiliations)
    .values({
      planId: plan.id,
      modality: "individual",
      holderUserId: userId,
      source: "instagram",
      status: "active",
      startsAt: new Date(now - DAY),
      reviewDueAt: new Date(now + 30 * DAY),
      endsAt: new Date(now + 37 * DAY),
      approvedBy: approver,
      validatedAt: new Date(now - DAY),
      ...extra,
    })
    .returning();
  return { userId, approver, plan, aff: aff! };
}

describe("direito de Membro Apoiador", () => {
  it("filiação do Instagram aprovada libera o apoiador e os materiais exclusivos", async () => {
    const { userId } = await approvedSupporter();
    const actor = await loadActor(db, userId);
    expect(actor.entitlements).toEqual({ exclusiveMaterials: true, supporter: true });
    expect(decide(actor, "audience.view", { kind: "audience", level: "supporters" }).allowed).toBe(true);
    const [row] = await db.execute<{ ok: boolean }>(sql`select public.is_supporter(${userId}::uuid) as ok`);
    expect(row?.ok).toBe(true);
  });

  it("suspensão tira o acesso na hora", async () => {
    const { userId, aff, approver } = await approvedSupporter();
    await db
      .update(affiliations)
      .set({ status: "suspended", suspendedAt: new Date(), suspendedBy: approver, suspensionReason: "cancelou" })
      .where(eq(affiliations.id, aff.id));
    const actor = await loadActor(db, userId);
    expect(actor.entitlements.supporter).toBe(false);
    expect(decide(actor, "supporter.area.view").allowed).toBe(false);
  });

  it("vencida não vale, mesmo com status ativo", async () => {
    const now = Date.now();
    const { userId } = await approvedSupporter({
      startsAt: new Date(now - 40 * DAY),
      reviewDueAt: new Date(now - 10 * DAY),
      endsAt: new Date(now - 3 * DAY),
      validatedAt: new Date(now - 40 * DAY),
    });
    expect((await loadActor(db, userId)).entitlements.supporter).toBe(false);
  });

  it("conta gratuita não é apoiadora", async () => {
    const actor = await loadActor(db, await createAuthUser(db));
    expect(actor.entitlements).toEqual({ exclusiveMaterials: false, supporter: false });
  });
});

describe("regras do banco", () => {
  it("filiação do Instagram não fica ativa sem aprovação registrada", async () => {
    const plan = await instagramPlan();
    const userId = await createAuthUser(db);
    await expect(
      db.insert(affiliations).values({
        planId: plan.id,
        modality: "individual",
        holderUserId: userId,
        source: "instagram",
        status: "active",
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 30 * DAY),
      }),
    ).rejects.toThrow();
  });

  it("só administração Centauri pode constar como quem aprovou", async () => {
    const plan = await instagramPlan();
    const userId = await createAuthUser(db);
    await expect(
      db.insert(affiliations).values({
        planId: plan.id,
        modality: "individual",
        holderUserId: userId,
        source: "instagram",
        status: "active",
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 30 * DAY),
        approvedBy: userId,
        validatedAt: new Date(),
      }),
    ).rejects.toThrow();
  });

  it("uma filiação do Instagram em vigor por pessoa", async () => {
    const { userId, plan, approver } = await approvedSupporter();
    await expect(
      db.insert(affiliations).values({
        planId: plan.id,
        modality: "individual",
        holderUserId: userId,
        source: "instagram",
        status: "active",
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 30 * DAY),
        approvedBy: approver,
        validatedAt: new Date(),
      }),
    ).rejects.toThrow();
  });

  it("suspensa exige data de suspensão", async () => {
    const { aff } = await approvedSupporter();
    await expect(
      db.update(affiliations).set({ status: "suspended" }).where(eq(affiliations.id, aff.id)),
    ).rejects.toThrow();
  });

  it("plano do Instagram não tem preço no site e não muda depois de aprovado", async () => {
    await expect(
      db.insert(plans).values({
        modality: "individual",
        name: "Instagram com preço",
        priceCents: 799,
        durationMonths: 1,
        channel: "instagram",
      }),
    ).rejects.toThrow();
    const plan = await instagramPlan();
    await expect(db.update(plans).set({ grantsSupporterArea: false }).where(eq(plans.id, plan.id))).rejects.toThrow();
  });

  it("histórico é somente inserção", async () => {
    const { aff, approver } = await approvedSupporter();
    const [h] = await db
      .insert(affiliationHistory)
      .values({ affiliationId: aff.id, event: "approved", actorId: approver })
      .returning();
    await expect(
      db.update(affiliationHistory).set({ reason: "x" }).where(eq(affiliationHistory.id, h!.id)),
    ).rejects.toThrow();
    await expect(db.delete(affiliationHistory).where(eq(affiliationHistory.id, h!.id))).rejects.toThrow();
  });

  it("pedido do Instagram: um pendente por pessoa, @ válido, aprovado exige filiação", async () => {
    const userId = await createAuthUser(db);
    const code = () => `CENT-${Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, "X")}`;
    await db
      .insert(instagramLinkRequests)
      .values({ userId, instagramUsername: "clube.teste_1", verificationCode: code() });
    await expect(
      db.insert(instagramLinkRequests).values({ userId, instagramUsername: "outro", verificationCode: code() }),
    ).rejects.toThrow();
    const other = await createAuthUser(db);
    await expect(
      db.insert(instagramLinkRequests).values({
        userId: other,
        instagramUsername: "nome com espaço",
        verificationCode: code(),
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(instagramLinkRequests).values({
        userId: other,
        instagramUsername: "valido",
        verificationCode: code(),
        status: "approved",
        reviewedAt: new Date(),
      }),
    ).rejects.toThrow();
  });

  it("API pública não lê as tabelas novas nem a função de apoiador", async () => {
    const rows = await db.execute<{ t: string; ok: boolean }>(sql`
      select t, has_table_privilege('anon', t, 'select') or has_table_privilege('authenticated', t, 'select') as ok
      from unnest(array['public.affiliation_history', 'public.instagram_link_requests']) as t
    `);
    for (const r of rows) expect(r.ok).toBe(false);
    const [fn] = await db.execute<{ ok: boolean }>(
      sql`select has_function_privilege('authenticated', 'public.is_supporter(uuid)', 'execute') as ok`,
    );
    expect(fn?.ok).toBe(false);
  });
});
