/**
 * Regra comercial de 12/12/2026 (D-042): assinatura só individual pelo Instagram.
 * Configurações e perguntas frequentes editáveis, busca no painel de apoiadores e
 * os cenários obrigatórios 1 a 6 (cadastro, pedido, aprovação, acesso, suspensão
 * sem apagar dados).
 */
import { desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { affiliationHistory, auditLog, plans, platformRoles, profiles, siteFaqs } from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import { listActivePlans } from "@/modules/affiliations";
import { ANONYMOUS, can, ForbiddenError } from "@/modules/permissions";
import {
  deleteFaq,
  instagramSubscribeUrl,
  listFaqsForAdmin,
  publishedFaqs,
  saveFaq,
  saveSupporterSettings,
  supporterPriceNote,
} from "@/modules/site";
import {
  approveSupporterRequest,
  listPendingSupporterRequests,
  listRejectedSupporterRequests,
  listSupporters,
  mySupporterStatus,
  rejectSupporterRequest,
  requestSupporterLink,
  suspendSupporter,
} from "@/modules/supporters";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

const run = Math.random().toString(36).slice(2, 7);
let admin: Awaited<ReturnType<typeof loadActor>>;
let moderator: Awaited<ReturnType<typeof loadActor>>;

beforeAll(async () => {
  const id = await createAuthUser(db);
  await db.insert(platformRoles).values({ userId: id, role: "centauri_admin" });
  admin = await loadActor(db, id);
  const mod = await createAuthUser(db);
  await db.insert(platformRoles).values({ userId: mod, role: "moderator" });
  moderator = await loadActor(db, mod);
  const [existing] = await db.select({ id: plans.id }).from(plans).where(eq(plans.channel, "instagram")).limit(1);
  if (!existing) {
    await db.insert(plans).values({
      modality: "individual",
      name: "Membro Apoiador — Instagram",
      priceCents: 0,
      durationMonths: 1,
      channel: "instagram",
      grantsSupporterArea: true,
      grantsExclusiveMaterials: true,
      status: "active",
      approvedAt: new Date(),
    });
  }
});

describe("configurações da assinatura", () => {
  it("só a administração altera; link precisa ser https; vazio volta ao valor inicial", async () => {
    const user = await loadActor(db, await createAuthUser(db));
    await expect(
      saveSupporterSettings(db, user, { instagramSubscribeUrl: "https://exemplo.test/x" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      saveSupporterSettings(db, moderator, { instagramSubscribeUrl: "https://exemplo.test/x" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      saveSupporterSettings(db, admin, { instagramSubscribeUrl: "http://inseguro.test" }),
    ).rejects.toMatchObject({ fieldErrors: { instagramSubscribeUrl: [expect.stringMatching(/https/)] } });

    const url = `https://www.instagram.com/clube-${run}/subscribe`;
    await saveSupporterSettings(db, admin, { instagramSubscribeUrl: url, supporterPriceNote: "R$ 7,99 por mês" });
    expect(await instagramSubscribeUrl(db)).toBe(url);
    expect(await supporterPriceNote(db)).toBe("R$ 7,99 por mês");
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "site.settings.update"))
      .orderBy(desc(auditLog.id))
      .limit(1);
    expect(audit?.actorId).toBe(admin.userId);

    await saveSupporterSettings(db, admin, { instagramSubscribeUrl: "", supporterPriceNote: "" });
    expect(await supporterPriceNote(db)).toBeNull();
    // Sem valor no painel, vale a variável INSTAGRAM_PROFILE_URL (ausente nos testes).
    expect(await instagramSubscribeUrl(db)).toBe(process.env.INSTAGRAM_PROFILE_URL ?? null);
  });
});

describe("perguntas frequentes", () => {
  it("migração trouxe perguntas publicadas para /apoiador e /planos", async () => {
    expect((await publishedFaqs(db, "apoiador")).length).toBeGreaterThan(0);
    expect((await publishedFaqs(db, "planos")).length).toBeGreaterThan(0);
  });

  it("administração cria, oculta, edita e apaga; páginas só mostram as publicadas", async () => {
    await expect(listFaqsForAdmin(db, moderator)).rejects.toBeInstanceOf(ForbiddenError);
    const question = `Pergunta de teste ${run}?`;
    const id = await saveFaq(db, admin, null, {
      page: "planos",
      question,
      answer: "Resposta de teste.",
      published: false,
    });
    expect((await publishedFaqs(db, "planos")).some((f) => f.id === id)).toBe(false);
    await saveFaq(db, admin, id, { page: "planos", question, answer: "Resposta nova.", published: true });
    expect((await publishedFaqs(db, "planos")).find((f) => f.id === id)?.answer).toBe("Resposta nova.");
    await expect(saveFaq(db, admin, id, { page: "planos", question: "a", answer: "b" })).rejects.toThrow();
    await deleteFaq(db, admin, id);
    expect(await db.select().from(siteFaqs).where(eq(siteFaqs.id, id))).toEqual([]);
    await expect(deleteFaq(db, admin, id)).rejects.toThrow(/não encontrada/);
  });
});

describe("sem cobrança no site (D-042)", () => {
  it("planos do Instagram não aparecem como contratáveis no site", async () => {
    expect((await listActivePlans(db)).some((p) => p.channel === "instagram")).toBe(false);
  });
});

describe("cenários obrigatórios 1 a 6", () => {
  it("cadastro, pedido, aprovação, acesso premium, suspensão sem apagar conta nem histórico", async () => {
    // 1. Cadastro gratuito: conta comum, sem acesso premium.
    const userId = await createAuthUser(db, { displayName: `Assinante ${run}` });
    let user = await loadActor(db, userId);
    expect(user.userId).toBe(userId);
    expect(can(user, "supporter.area.view")).toBe(false);
    expect(can(user, "audience.view", { kind: "audience", level: "supporters" })).toBe(false);

    // 2. Pede a validação informando o @. Declarar não libera nada.
    await requestSupporterLink(db, user, { instagramUsername: `assinante.${run}` });
    user = await loadActor(db, userId);
    expect(can(user, "supporter.area.view")).toBe(false);
    const pending = await listPendingSupporterRequests(db, admin, `assinante.${run}`);
    expect(pending).toHaveLength(1);
    // A busca também acha pelo nome e com "@".
    expect(await listPendingSupporterRequests(db, admin, `Assinante ${run}`)).toHaveLength(1);
    expect(await listPendingSupporterRequests(db, admin, `@assinante.${run}`)).toHaveLength(1);
    expect(await listPendingSupporterRequests(db, admin, `ninguem-${run}`)).toHaveLength(0);

    // 3. Só a administração aprova.
    await expect(approveSupporterRequest(db, user, { requestId: pending[0]!.id })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(approveSupporterRequest(db, moderator, { requestId: pending[0]!.id })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const affiliationId = await approveSupporterRequest(db, admin, { requestId: pending[0]!.id });

    // 4. Acesso premium liberado.
    user = await loadActor(db, userId);
    expect(can(user, "supporter.area.view")).toBe(true);
    expect(can(user, "audience.view", { kind: "audience", level: "supporters" })).toBe(true);
    const [listed] = await listSupporters(db, admin, "active", new Date(), `assinante.${run}`);
    expect(listed).toMatchObject({ affiliationId, instagramUsername: `assinante.${run}` });
    expect(listed?.validatedAt).toBeInstanceOf(Date);
    expect(listed?.approverName).toBeTruthy();

    // 5. Suspensão pela administração.
    await expect(suspendSupporter(db, user, { affiliationId, reason: "Tentativa" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await suspendSupporter(db, admin, { affiliationId, reason: "Assinatura cancelada no Instagram" });

    // 6. Acesso bloqueado, conta e histórico preservados.
    user = await loadActor(db, userId);
    expect(can(user, "supporter.area.view")).toBe(false);
    expect(can(user, "material.download", { kind: "material", access: "affiliates" })).toBe(false);
    const [profile] = await db.select().from(profiles).where(eq(profiles.id, userId));
    expect(profile?.status).toBe("active");
    const history = await db
      .select({ event: affiliationHistory.event })
      .from(affiliationHistory)
      .where(eq(affiliationHistory.affiliationId, affiliationId));
    expect(history.map((h) => h.event).sort()).toEqual(["approved", "suspended"]);
    const status = await mySupporterStatus(db, user);
    expect(status?.affiliation?.status).toBe("suspended");
    expect((await listSupporters(db, admin, "suspended", new Date(), `assinante.${run}`))[0]?.affiliationId).toBe(
      affiliationId,
    );
  });

  it("pedido recusado aparece no filtro de recusados com motivo e responsável", async () => {
    const user = await loadActor(db, await createAuthUser(db));
    await requestSupporterLink(db, user, { instagramUsername: `recusado.${run}` });
    const [req] = await listPendingSupporterRequests(db, admin, `recusado.${run}`);
    await rejectSupporterRequest(db, admin, { requestId: req!.id, note: "Não encontramos a assinatura." });
    const [rejected] = await listRejectedSupporterRequests(db, admin, `recusado.${run}`);
    expect(rejected).toMatchObject({
      instagramUsername: `recusado.${run}`,
      reviewNote: "Não encontramos a assinatura.",
    });
    expect(rejected?.reviewerName).toBeTruthy();
    await expect(listRejectedSupporterRequests(db, moderator)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listRejectedSupporterRequests(db, ANONYMOUS)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
