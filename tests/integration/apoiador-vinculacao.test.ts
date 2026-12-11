/**
 * Membro Apoiador (D-039): pedido de vinculação, análise pela administração,
 * renovação, suspensão e rotina diária.
 */
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SimulatedPaymentProvider } from "@/adapters/payments";
import { affiliationHistory, affiliations, notifications, plans, platformRoles } from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import { createPlan, listActivePlans, purchase, runDailyAffiliationJobs } from "@/modules/affiliations";
import { ForbiddenError } from "@/modules/permissions";
import {
  approveSupporterRequest,
  cancelMySupporterRequest,
  listPendingSupporterRequests,
  listSupporters,
  mySupporterStatus,
  reactivateSupporter,
  rejectSupporterRequest,
  renewSupporter,
  requestSupporterLink,
  supporterHistory,
  supporterCounts,
  suspendSupporter,
} from "@/modules/supporters";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

const DAY = 86_400_000;
// @ únicos por execução (o banco local não é zerado entre execuções).
const run = Math.random().toString(36).slice(2, 7);
const h = (name: string) => `${name}.${run}`;
let admin: Awaited<ReturnType<typeof loadActor>>;

async function newUser() {
  return loadActor(db, await createAuthUser(db));
}

beforeAll(async () => {
  const id = await createAuthUser(db);
  await db.insert(platformRoles).values({ userId: id, role: "centauri_admin" });
  admin = await loadActor(db, id);
});

describe("vinculação", () => {
  beforeAll(async () => {
    await db.insert(plans).values({
      modality: "individual",
      name: "Membro Apoiador — Instagram",
      benefits: ["Biblioteca completa"],
      priceCents: 0,
      durationMonths: 1,
      channel: "instagram",
      grantsSupporterArea: true,
      grantsExclusiveMaterials: true,
      status: "active",
      approvedAt: new Date(),
    });
  });

  it("pede com o @ normalizado e recebe um código; não repete pedido pendente", async () => {
    const user = await newUser();
    const { code } = await requestSupporterLink(db, user, {
      instagramUsername: ` https://instagram.com/Fulana.Ciencia.${run}/ `,
    });
    expect(code).toMatch(/^CENT-[A-HJ-NP-Z2-9]{4}$/);
    const status = await mySupporterStatus(db, user);
    expect(status?.request).toMatchObject({ instagramUsername: h("fulana.ciencia"), status: "pending" });
    await expect(requestSupporterLink(db, user, { instagramUsername: "outra" })).rejects.toThrow(/em análise/);
    // Digitou errado: cancela e pede de novo.
    await cancelMySupporterRequest(db, user);
    await expect(cancelMySupporterRequest(db, user)).rejects.toThrow(/Não há pedido/);
    await requestSupporterLink(db, user, { instagramUsername: h("fulana.certa") });
    await expect(requestSupporterLink(db, await newUser(), { instagramUsername: "nome inválido!" })).rejects.toThrow();
  });

  it("visitante não pede; quem não é administrador não aprova nem vê a fila", async () => {
    const { ANONYMOUS } = await import("@/modules/permissions");
    await expect(requestSupporterLink(db, ANONYMOUS, { instagramUsername: "x" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const user = await newUser();
    const { id } = await requestSupporterLink(db, user, { instagramUsername: h("tenta.se.aprovar") });
    await expect(approveSupporterRequest(db, user, { requestId: id })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listPendingSupporterRequests(db, user)).rejects.toBeInstanceOf(ForbiddenError);
    const moderatorId = await createAuthUser(db);
    await db.insert(platformRoles).values({ userId: moderatorId, role: "moderator" });
    const moderator = await loadActor(db, moderatorId);
    await expect(approveSupporterRequest(db, moderator, { requestId: id })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("aprovação libera o apoiador na hora, com histórico e aviso", async () => {
    const user = await newUser();
    const { id } = await requestSupporterLink(db, user, { instagramUsername: h("aprovada") });
    expect((await listPendingSupporterRequests(db, admin)).some((r) => r.id === id)).toBe(true);
    const affId = await approveSupporterRequest(db, admin, { requestId: id, note: "Conferido no app" });
    // startsAt = agora; o direito vale a partir do instante seguinte.
    await new Promise((r) => setTimeout(r, 5));
    const reloaded = await loadActor(db, user.userId);
    expect(reloaded.entitlements.supporter).toBe(true);
    const [aff] = await db.select().from(affiliations).where(eq(affiliations.id, affId));
    expect(aff).toMatchObject({ source: "instagram", status: "active", approvedBy: admin.userId });
    expect(aff!.endsAt!.getTime() - aff!.reviewDueAt!.getTime()).toBe(7 * DAY);
    const history = await supporterHistory(db, admin, affId);
    expect(history.map((h) => h.event)).toEqual(["approved"]);
    const notes = await db.select().from(notifications).where(eq(notifications.userId, user.userId!));
    expect(notes.some((n) => n.kind === "supporter.approved")).toBe(true);
    await expect(approveSupporterRequest(db, admin, { requestId: id })).rejects.toThrow(/já foi analisado/);
    await expect(requestSupporterLink(db, reloaded, { instagramUsername: h("aprovada") })).rejects.toThrow(
      /já é Membro/,
    );
  });

  it("o mesmo @ não fica em vigor em duas contas", async () => {
    const first = await newUser();
    const { id } = await requestSupporterLink(db, first, { instagramUsername: h("unico.no.instagram") });
    await approveSupporterRequest(db, admin, { requestId: id });
    await expect(
      requestSupporterLink(db, await newUser(), {
        instagramUsername: h("Unico.No.Instagram").replace(run, run.toUpperCase()),
      }),
    ).rejects.toThrow(/outra conta/);
  });

  it("recusa com motivo; a pessoa pode pedir de novo", async () => {
    const user = await newUser();
    const { id } = await requestSupporterLink(db, user, { instagramUsername: h("nao.assinou") });
    await expect(rejectSupporterRequest(db, admin, { requestId: id, note: "" })).rejects.toThrow();
    await rejectSupporterRequest(db, admin, { requestId: id, note: "Não encontramos a assinatura." });
    const status = await mySupporterStatus(db, user);
    expect(status?.request).toMatchObject({ status: "rejected", reviewNote: "Não encontramos a assinatura." });
    await requestSupporterLink(db, user, { instagramUsername: h("nao.assinou") });
  });

  it("suspensão tira o acesso, reativação devolve; renovação estende o período", async () => {
    const user = await newUser();
    const { id } = await requestSupporterLink(db, user, { instagramUsername: h("ciclo.completo") });
    const affId = await approveSupporterRequest(db, admin, { requestId: id }, new Date(Date.now() - DAY));
    expect((await loadActor(db, user.userId)).entitlements.supporter).toBe(true);

    await expect(
      suspendSupporter(db, user, { affiliationId: affId, reason: "teste de permissão" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect((await supporterCounts(db, admin)).active).toBeGreaterThanOrEqual(1);
    await expect(supporterCounts(db, user)).rejects.toBeInstanceOf(ForbiddenError);
    await suspendSupporter(db, admin, { affiliationId: affId, reason: "Cancelou no Instagram" });
    expect((await loadActor(db, user.userId)).entitlements.supporter).toBe(false);
    // Outros arquivos de teste rodam em paralelo no mesmo banco: confere o mínimo, não a diferença exata.
    expect((await supporterCounts(db, admin)).suspended).toBeGreaterThanOrEqual(1);
    expect((await listSupporters(db, admin, "suspended")).some((s) => s.affiliationId === affId)).toBe(true);
    await expect(requestSupporterLink(db, user, { instagramUsername: h("ciclo.completo") })).rejects.toThrow(
      /suspensa/,
    );

    const { expired } = await reactivateSupporter(db, admin, { affiliationId: affId });
    expect(expired).toBe(false);
    expect((await loadActor(db, user.userId)).entitlements.supporter).toBe(true);

    const [before] = await db.select().from(affiliations).where(eq(affiliations.id, affId));
    await renewSupporter(db, admin, { affiliationId: affId });
    const [after] = await db.select().from(affiliations).where(eq(affiliations.id, affId));
    expect(after!.endsAt!.getTime()).toBeGreaterThan(before!.endsAt!.getTime());
    const events = (await supporterHistory(db, admin, affId)).map((h) => h.event);
    expect(events).toEqual(["renewed", "reactivated", "suspended", "approved"]);
  });

  it("rotina diária: avisa na revisão, vence no fim e registra no histórico", async () => {
    const user = await newUser();
    const { id } = await requestSupporterLink(db, user, { instagramUsername: h("vai.vencer") });
    const start = new Date(Date.now() - 32 * DAY);
    const affId = await approveSupporterRequest(db, admin, { requestId: id }, start);
    // 32 dias depois do início: dentro da tolerância (revisão em ~1 mês, fim 7 dias depois).
    await runDailyAffiliationJobs(db, null);
    const notes = await db.select().from(notifications).where(eq(notifications.userId, user.userId!));
    expect(notes.some((n) => n.kind === "supporter.review")).toBe(true);
    expect(notes.some((n) => n.kind === "affiliation.expiring")).toBe(false);

    await runDailyAffiliationJobs(db, null, new Date(start.getTime() + 60 * DAY));
    const [aff] = await db.select().from(affiliations).where(eq(affiliations.id, affId));
    expect(aff!.status).toBe("expired");
    const hist = await db.select().from(affiliationHistory).where(eq(affiliationHistory.affiliationId, affId));
    expect(hist.some((h) => h.event === "expired")).toBe(true);
    // Vencida pode ser renovada depois de nova conferência.
    await renewSupporter(db, admin, { affiliationId: affId });
    expect((await loadActor(db, user.userId)).entitlements.supporter).toBe(true);
  });
});

describe("plano do Instagram no cadastro e na venda", () => {
  it("não aparece nem é vendido no site", async () => {
    const active = await listActivePlans(db);
    expect(active.every((p) => p.channel === "internal")).toBe(true);
    const [ig] = await db
      .select()
      .from(plans)
      .where(and(eq(plans.channel, "instagram"), eq(plans.status, "active")))
      .limit(1);
    const user = await newUser();
    await expect(
      purchase(
        db,
        new SimulatedPaymentProvider(),
        user,
        { planId: ig!.id, holder: "self", method: "pix" },
        { email: "x@exemplo.test" },
      ),
    ).rejects.toThrow(/Instagram/);
  });

  it("cadastro exige valor 0 e modalidade individual", async () => {
    const base = { name: "Apoiador IG", durationMonths: 1, channel: "instagram" as const, grantsSupporterArea: true };
    await expect(createPlan(db, admin, { ...base, modality: "individual", price: "7,99" })).rejects.toThrow();
    await expect(createPlan(db, admin, { ...base, modality: "group", price: "0" })).rejects.toThrow();
    await expect(createPlan(db, admin, { ...base, modality: "individual", price: "0" })).resolves.toBeTypeOf("string");
  });
});
