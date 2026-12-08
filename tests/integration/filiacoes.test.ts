import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { SimulatedPaymentProvider } from "@/adapters/payments";
import { affiliations, auditLog, memberships, notifications, payments, plans, platformRoles } from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import {
  addMonths,
  applyPaymentEvent,
  createPlan,
  financeOverview,
  getPayment,
  myAffiliations,
  paymentsCsv,
  purchase,
  refundPayment,
  reviewPlan,
  runDailyAffiliationJobs,
  setAutoRenew,
  simulatePayment,
  submitPlan,
  updatePlan,
} from "@/modules/affiliations";
import { loadOrganizationRef } from "@/modules/organizations";
import { can, decide, ForbiddenError } from "@/modules/permissions";
import { createAuthUser, createOrganization, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

const provider = new SimulatedPaymentProvider();
const email = { email: "teste@exemplo.test" };

async function withRole(role: "centauri_admin" | "super_admin") {
  const id = await createAuthUser(db);
  await db.insert(platformRoles).values({ userId: id, role });
  return loadActor(db, id);
}

/** Plano aprovado direto no banco (o fluxo de aprovação tem teste próprio). */
async function activePlan(
  modality: "individual" | "institutional" | "group",
  extra: Partial<typeof plans.$inferInsert> = {},
) {
  const [p] = await db
    .insert(plans)
    .values({
      modality,
      name: `Plano ${modality} ${Math.random().toString(36).slice(2, 7)}`,
      priceCents: 12000,
      durationMonths: 12,
      status: "active",
      approvedAt: new Date(),
      ...extra,
    })
    .returning();
  return p!;
}

async function groupWithAdmin() {
  const userId = await createAuthUser(db);
  const orgId = await createOrganization(db, { type: "independent_group" });
  await db.insert(memberships).values({ organizationId: orgId, userId, role: "group_admin", status: "active" });
  return { orgId, actor: await loadActor(db, userId) };
}

describe("planos", () => {
  it("administração cria rascunho, superadministrador aprova; preço aprovado não muda", async () => {
    const admin = await withRole("centauri_admin");
    const superAdmin = await withRole("super_admin");
    const plain = await loadActor(db, await createAuthUser(db));
    const input = { modality: "individual" as const, name: "Individual anual", price: "120,00", durationMonths: 12 };
    await expect(createPlan(db, plain, input)).rejects.toBeInstanceOf(ForbiddenError);
    const id = await createPlan(db, admin, input);
    await updatePlan(db, admin, id, { ...input, price: "99,90", benefits: "Materiais exclusivos\nFóruns" });
    await submitPlan(db, admin, id);
    await expect(reviewPlan(db, admin, id, true)).rejects.toBeInstanceOf(ForbiddenError);
    await reviewPlan(db, superAdmin, id, true);
    const [p] = await db.select().from(plans).where(eq(plans.id, id));
    expect(p).toMatchObject({ status: "active", priceCents: 9990, benefits: ["Materiais exclusivos", "Fóruns"] });
    await expect(updatePlan(db, admin, id, input)).rejects.toThrow(/rascunho/);
    // Nem direto no banco.
    await expect(db.update(plans).set({ priceCents: 1 }).where(eq(plans.id, id))).rejects.toThrow();
    const audit = await db.select().from(auditLog).where(eq(auditLog.targetId, id));
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(["plan.create", "plan.submit", "plan.approve"]));
  });
});

describe("contratação e pagamento simulado", () => {
  it("individual: cobrança PIX, confirmação ativa por 12 meses e libera material exclusivo", async () => {
    const plan = await activePlan("individual", { grantsExclusiveMaterials: true });
    const userId = await createAuthUser(db);
    let actor = await loadActor(db, userId);
    expect(can(actor, "material.download", { kind: "material", access: "affiliates" })).toBe(false);

    await expect(purchase(db, null, actor, { planId: plan.id, holder: "self", method: "pix" }, email)).rejects.toThrow(
      /não está disponível/,
    );
    const { paymentId, affiliationId } = await purchase(
      db,
      provider,
      actor,
      { planId: plan.id, holder: "self", method: "pix" },
      email,
    );
    const pay = await getPayment(db, actor, paymentId);
    expect(pay.payment.pixCode).toMatch(/^PIX-SIMULADO-/);
    expect(pay.affiliation!.status).toBe("pending_payment");

    // Outra pessoa não vê nem simula.
    const other = await loadActor(db, await createAuthUser(db));
    await expect(getPayment(db, other, paymentId)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(simulatePayment(db, provider, other, paymentId, "paid")).rejects.toBeInstanceOf(ForbiddenError);

    await simulatePayment(db, provider, actor, paymentId, "paid");
    const [aff] = await db.select().from(affiliations).where(eq(affiliations.id, affiliationId));
    expect(aff!.status).toBe("active");
    expect(aff!.endsAt!.getTime()).toBe(addMonths(aff!.startsAt!, 12).getTime());
    const [p] = await db.select().from(payments).where(eq(payments.id, paymentId));
    expect(p!.receiptNumber).toMatch(/^CC-\d{4}-\d{6}$/);

    actor = await loadActor(db, userId);
    expect(can(actor, "material.download", { kind: "material", access: "affiliates" })).toBe(true);
    const notes = await db.select().from(notifications).where(eq(notifications.userId, userId));
    expect(notes.some((n) => n.kind === "affiliation.active")).toBe(true);
  });

  it("o mesmo evento do provedor não é aplicado duas vezes", async () => {
    const plan = await activePlan("individual");
    const actor = await loadActor(db, await createAuthUser(db));
    const { paymentId } = await purchase(
      db,
      provider,
      actor,
      { planId: plan.id, holder: "self", method: "card" },
      email,
    );
    const [p] = await db.select().from(payments).where(eq(payments.id, paymentId));
    const event = { eventId: `evt-${paymentId}`, providerRef: p!.providerRef!, status: "paid" as const, raw: {} };
    expect((await applyPaymentEvent(db, provider.id, event)).applied).toBe(true);
    expect((await applyPaymentEvent(db, provider.id, event)).applied).toBe(false);
    // Pagamento confirmado não volta a "recusado".
    await applyPaymentEvent(db, provider.id, { ...event, eventId: `evt2-${paymentId}`, status: "failed" });
    const [after] = await db.select().from(payments).where(eq(payments.id, paymentId));
    expect(after!.status).toBe("paid");
  });

  it("grupo: só o administrador contrata; plano de outra modalidade é recusado; fórum privado depende do plano", async () => {
    const { orgId, actor } = await groupWithAdmin();
    const memberId = await createAuthUser(db);
    await db.insert(memberships).values({ organizationId: orgId, userId: memberId, role: "member", status: "active" });
    const member = await loadActor(db, memberId);
    const groupPlan = await activePlan("group", { grantsPrivateForums: true, grantsExclusiveMaterials: true });
    const schoolPlan = await activePlan("institutional");

    await expect(
      purchase(db, provider, member, { planId: groupPlan.id, holder: orgId, method: "pix" }, email),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      purchase(db, provider, actor, { planId: schoolPlan.id, holder: orgId, method: "pix" }, email),
    ).rejects.toThrow(/institucional/);

    const before = await loadOrganizationRef(db, orgId);
    expect(decide(actor, "forum.private.create", { kind: "organization", organization: before! }).allowed).toBe(false);

    const { paymentId } = await purchase(
      db,
      provider,
      actor,
      { planId: groupPlan.id, holder: orgId, method: "boleto" },
      email,
    );
    await simulatePayment(db, provider, actor, paymentId, "paid");
    const after = await loadOrganizationRef(db, orgId);
    expect(after).toMatchObject({ hasActiveAffiliation: true, privateForums: true });
    expect(decide(actor, "forum.private.create", { kind: "organization", organization: after! }).allowed).toBe(true);
    // Participante do grupo herda o acesso a material exclusivo.
    const reloaded = await loadActor(db, memberId);
    expect(reloaded.entitlements.exclusiveMaterials).toBe(true);

    const mine = await myAffiliations(db, actor);
    const group = mine.find((m) => m.holder === orgId);
    expect(group?.current?.aff.status).toBe("active");
    expect(group?.payments).toHaveLength(1);
  });

  it("clube da escola herda a filiação institucional", async () => {
    const userId = await createAuthUser(db);
    const school = await createOrganization(db, { type: "school" });
    const club = await createOrganization(db, { type: "club", parentId: school });
    await db
      .insert(memberships)
      .values({ organizationId: school, userId, role: "institutional_admin", status: "active" });
    const actor = await loadActor(db, userId);
    const plan = await activePlan("institutional");
    const { paymentId } = await purchase(
      db,
      provider,
      actor,
      { planId: plan.id, holder: school, method: "pix" },
      email,
    );
    await simulatePayment(db, provider, actor, paymentId, "paid");
    expect((await loadOrganizationRef(db, club))?.hasActiveAffiliation).toBe(true);
  });

  it("escola ainda não aprovada não contrata", async () => {
    const userId = await createAuthUser(db);
    const school = await createOrganization(db, { type: "school" });
    await db.execute(`update public.organizations set status = 'pending' where id = '${school}'` as never);
    await db
      .insert(memberships)
      .values({ organizationId: school, userId, role: "institutional_admin", status: "active" });
    const actor = await loadActor(db, userId);
    const plan = await activePlan("institutional");
    await expect(
      purchase(db, provider, actor, { planId: plan.id, holder: school, method: "pix" }, email),
    ).rejects.toThrow(/aprovada/);
  });

  it("renovação começa no fim do período vigente; nova cobrança cancela a anterior em aberto", async () => {
    const plan = await activePlan("individual", { durationMonths: 6 });
    const actor = await loadActor(db, await createAuthUser(db));
    const first = await purchase(db, provider, actor, { planId: plan.id, holder: "self", method: "pix" }, email);
    await simulatePayment(db, provider, actor, first.paymentId, "paid");
    const [a1] = await db.select().from(affiliations).where(eq(affiliations.id, first.affiliationId));

    const abandoned = await purchase(db, provider, actor, { planId: plan.id, holder: "self", method: "pix" }, email);
    const second = await purchase(db, provider, actor, { planId: plan.id, holder: "self", method: "card" }, email);
    const [old] = await db.select().from(payments).where(eq(payments.id, abandoned.paymentId));
    expect(old!.status).toBe("cancelled");

    await simulatePayment(db, provider, actor, second.paymentId, "paid");
    const [a2] = await db.select().from(affiliations).where(eq(affiliations.id, second.affiliationId));
    expect(a2!.renewalOf).toBe(first.affiliationId);
    expect(a2!.startsAt!.getTime()).toBe(a1!.endsAt!.getTime());
    expect(a2!.endsAt!.getTime()).toBe(addMonths(a1!.endsAt!, 6).getTime());
  });

  it("renovação automática só com cartão", async () => {
    const plan = await activePlan("individual");
    const actor = await loadActor(db, await createAuthUser(db));
    await expect(
      purchase(db, provider, actor, { planId: plan.id, holder: "self", method: "pix", autoRenew: true }, email),
    ).rejects.toThrow(/cartão/);
    const pix = await purchase(db, provider, actor, { planId: plan.id, holder: "self", method: "pix" }, email);
    await simulatePayment(db, provider, actor, pix.paymentId, "paid");
    await expect(setAutoRenew(db, actor, pix.affiliationId, true)).rejects.toThrow(/cartão/);
  });
});

describe("rotina diária", () => {
  it("avisa antes do vencimento, cria a renovação automática, marca vencidas e cobranças atrasadas", async () => {
    const plan = await activePlan("individual", { durationMonths: 1 });
    const userId = await createAuthUser(db);
    const actor = await loadActor(db, userId);
    const { affiliationId, paymentId } = await purchase(
      db,
      provider,
      actor,
      { planId: plan.id, holder: "self", method: "card", autoRenew: true },
      email,
    );
    await simulatePayment(db, provider, actor, paymentId, "paid");
    const [aff] = await db.select().from(affiliations).where(eq(affiliations.id, affiliationId));

    // 5 dias antes do fim: aviso de 7 dias e cobrança da renovação.
    const fiveBefore = new Date(aff!.endsAt!.getTime() - 5 * 86_400_000);
    const r1 = await runDailyAffiliationJobs(db, provider, fiveBefore);
    expect(r1.renewals).toBeGreaterThanOrEqual(1);
    const [renewal] = await db.select().from(affiliations).where(eq(affiliations.renewalOf, affiliationId));
    expect(renewal).toMatchObject({ status: "pending_payment", autoRenew: true });
    const [again] = await db.select().from(affiliations).where(eq(affiliations.id, affiliationId));
    expect(again!.expiryNotices).toEqual(expect.arrayContaining([7, 30]));
    // Rodar de novo não duplica.
    await runDailyAffiliationJobs(db, provider, fiveBefore);
    const renewals = await db.select().from(affiliations).where(eq(affiliations.renewalOf, affiliationId));
    expect(renewals).toHaveLength(1);

    // Depois do vencimento sem pagar: filiação vencida e cobrança atrasada.
    const after = new Date(aff!.endsAt!.getTime() + 2 * 86_400_000);
    await runDailyAffiliationJobs(db, provider, after);
    const [expired] = await db.select().from(affiliations).where(eq(affiliations.id, affiliationId));
    expect(expired!.status).toBe("expired");
    const [renewalPay] = await db.select().from(payments).where(eq(payments.affiliationId, renewal!.id));
    expect(renewalPay!.status).toBe("overdue");
    const kinds = (await db.select().from(notifications).where(eq(notifications.userId, userId))).map((n) => n.kind);
    expect(kinds).toEqual(
      expect.arrayContaining(["affiliation.expiring", "affiliation.renewal", "affiliation.expired"]),
    );
  });
});

describe("painel financeiro e reembolso", () => {
  it("só a administração vê; só o superadministrador reembolsa e a filiação é cancelada", async () => {
    const admin = await withRole("centauri_admin");
    const superAdmin = await withRole("super_admin");
    const plain = await loadActor(db, await createAuthUser(db));
    await expect(financeOverview(db, plain)).rejects.toBeInstanceOf(ForbiddenError);
    const overview = await financeOverview(db, admin);
    expect(overview.revenueByMonth.length).toBeGreaterThan(0);
    const csv = await paymentsCsv(db, admin);
    expect(csv.split("\r\n")[0]).toContain("titular;modalidade");

    const plan = await activePlan("individual");
    const buyer = await loadActor(db, await createAuthUser(db));
    const { paymentId, affiliationId } = await purchase(
      db,
      provider,
      buyer,
      { planId: plan.id, holder: "self", method: "pix" },
      email,
    );
    await simulatePayment(db, provider, buyer, paymentId, "paid");
    await expect(refundPayment(db, provider, admin, { paymentId, reason: "Pedido da pessoa" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await refundPayment(db, provider, superAdmin, { paymentId, reason: "Pedido da pessoa" });
    const [a] = await db.select().from(affiliations).where(eq(affiliations.id, affiliationId));
    expect(a!.status).toBe("cancelled");
    const [log] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.targetId, paymentId), eq(auditLog.action, "payment.refund")));
    expect(log?.actorId).toBe(superAdmin.userId);
  });
});
