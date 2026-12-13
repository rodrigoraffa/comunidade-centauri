import { and, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { SimulatedPaymentProvider } from "@/adapters/payments";
import {
  affiliations,
  auditLog,
  certificates,
  memberships,
  offerings,
  payments,
  plans,
  platformRoles,
  registrations,
  sealApplications,
  sealAwards,
  sealCriteria,
  sealCriteriaVersions,
  sealHistory,
  sealReviews,
  wizardSessions,
} from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import { getPayment, refundPayment, simulatePayment } from "@/modules/affiliations";
import {
  addSession,
  cancelMyRegistration,
  createOffering,
  deleteDraftOffering,
  finishOffering,
  getCertificateForDownload,
  getOfferingAdmin,
  getOfferingPage,
  issueCertificates,
  listOfferingsForAdmin,
  myRegistrations,
  offeringCoverFor,
  publishOffering,
  recordAttendance,
  register,
  registrationsCsv,
  reviewOfferingPrice,
  revokeCertificate,
  setOfferingCover,
  updateOffering,
  verifyCertificate,
  type OfferingInput,
} from "@/modules/courses";
import { ForbiddenError } from "@/modules/permissions";
import {
  activeSealVersion,
  appealApplication,
  assignEvaluator,
  createSealVersion,
  decideApplication,
  declareNoConflict,
  getApplication,
  previewResult,
  reviewSealVersion,
  saveCriterion,
  saveEvidence,
  saveReview,
  screenApplication,
  setAwardStatus,
  setEvaluator,
  startApplication,
  submitApplication,
  submitSealVersion,
  verifyAward,
} from "@/modules/seal";
import { createWizardSession, deleteWizardSession, getWizardResult, listMyWizardSessions } from "@/modules/wizard";
import { createAuthUser, createOrganization, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(async () => {
  await db.delete(platformRoles).where(eq(platformRoles.role, "super_admin"));
  await close();
});

// Limite de dois superadministradores (gatilho no banco): cada teste começa sem nenhum.
beforeEach(async () => {
  await db.delete(platformRoles).where(eq(platformRoles.role, "super_admin"));
});

const provider = new SimulatedPaymentProvider();
const customer = { name: "", email: "teste@exemplo.test" };

async function userWith(roles: ("centauri_admin" | "super_admin")[] = []) {
  const id = await createAuthUser(db);
  for (const role of roles) await db.insert(platformRoles).values({ userId: id, role });
  return loadActor(db, id);
}

async function activeAffiliation(holder: { userId?: string; orgId?: string }) {
  const [plan] = await db
    .insert(plans)
    .values({
      modality: holder.userId ? "individual" : "institutional",
      name: `Plano ${Math.random().toString(36).slice(2, 8)}`,
      priceCents: 1000,
      durationMonths: 12,
      status: "active",
      approvedAt: new Date(),
    })
    .returning();
  await db.insert(affiliations).values({
    planId: plan!.id,
    modality: plan!.modality,
    holderUserId: holder.userId ?? null,
    holderOrganizationId: holder.orgId ?? null,
    status: "active",
    startsAt: new Date(Date.now() - 86_400_000),
    endsAt: new Date(Date.now() + 300 * 86_400_000),
  });
}

const local = (d: Date) => new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 16);
const DAY = 86_400_000;

function offeringInput(over: Partial<OfferingInput> = {}): OfferingInput {
  const start = new Date(Date.now() + 10 * DAY);
  return {
    kind: "course",
    title: `Astronomia para professores ${Math.random().toString(36).slice(2, 7)}`,
    summary: "Curso introdutório de astronomia observacional.",
    format: "online",
    startsAt: local(start),
    endsAt: local(new Date(start.getTime() + 7 * DAY)),
    workloadHours: 8,
    price: "0",
    certificate: true,
    minAttendancePct: 50,
    ...over,
  };
}

// ---------------------------------------------------------------------------

describe("assistente de criação de clubes", () => {
  const answers = {
    title: "Clube Órion",
    institutionType: "public_school" as const,
    ageRange: "15_17" as const,
    schoolLevel: "medio" as const,
    areas: ["astronomy" as const],
    participants: "11_25" as const,
    resources: ["telescope" as const],
    infrastructure: ["outdoor" as const],
    teacherAvailability: "2_4h" as const,
    goals: ["outreach" as const],
    olympiads: "high" as const,
    practical: "high" as const,
    experience: "some" as const,
  };

  it("cadastrado gera relatório; só ele vê; visitante não usa", async () => {
    const me = await userWith();
    const other = await userWith();
    const anon = await loadActor(db, null);
    await expect(createWizardSession(db, anon, answers)).rejects.toBeInstanceOf(ForbiddenError);
    const { id } = await createWizardSession(db, me, answers);
    const r = await getWizardResult(db, me, id);
    expect(r.report.activities.map((a) => a.title)).toContain("Sessão de observação com telescópio");
    expect(Array.isArray(r.materials)).toBe(true);
    await expect(getWizardResult(db, other, id)).rejects.toThrow(/não encontrado/);
    expect((await listMyWizardSessions(db, me)).map((s) => s.id)).toContain(id);
    expect(await listMyWizardSessions(db, other)).toHaveLength(0);
    await expect(deleteWizardSession(db, other, id)).rejects.toThrow(/não encontrado/);
    await deleteWizardSession(db, me, id);
    expect(await db.select().from(wizardSessions).where(eq(wizardSessions.id, id))).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------

describe("cursos e eventos", () => {
  it("gratuito: administração publica; inscrição confirma na hora; vagas são respeitadas", async () => {
    const admin = await userWith(["centauri_admin"]);
    const plain = await userWith();
    await expect(createOffering(db, plain, offeringInput())).rejects.toBeInstanceOf(ForbiddenError);
    const o = await createOffering(db, admin, offeringInput({ seats: "1" }));
    // Rascunho não aparece para o público.
    await expect(getOfferingPage(db, plain, o.slug)).rejects.toThrow(/não encontrado/);
    await expect(register(db, provider, plain, { offeringId: o.id }, customer)).rejects.toThrow(/não estão abertas/);
    expect((await publishOffering(db, admin, o.id)).status).toBe("published");

    const r = await register(db, provider, plain, { offeringId: o.id }, customer);
    expect(r.paymentId).toBeNull();
    const [reg] = await db.select().from(registrations).where(eq(registrations.id, r.registrationId));
    expect(reg!.status).toBe("confirmed");
    await expect(register(db, provider, plain, { offeringId: o.id }, customer)).rejects.toThrow(/já está inscrito/);
    const second = await userWith();
    await expect(register(db, provider, second, { offeringId: o.id }, customer)).rejects.toThrow(/esgotaram/);

    // Desistência libera a vaga.
    await cancelMyRegistration(db, plain, r.registrationId);
    await register(db, provider, second, { offeringId: o.id }, customer);
    const page = await getOfferingPage(db, second, o.slug);
    expect(page.seatsLeft).toBe(0);
    expect(page.myRegistration?.status).toBe("confirmed");
  });

  it("link externo (D-047): só https; página traz o link; inscrição pela plataforma é recusada", async () => {
    const admin = await userWith(["centauri_admin"]);
    const plain = await userWith();
    await expect(createOffering(db, admin, offeringInput({ externalUrl: "http://exemplo.com/curso" }))).rejects.toThrow(
      /campos destacados/,
    );
    await expect(createOffering(db, admin, offeringInput({ externalUrl: "javascript:alert(1)" }))).rejects.toThrow(
      /campos destacados/,
    );
    const o = await createOffering(db, admin, offeringInput({ externalUrl: "https://exemplo.hotmart.host/curso" }));
    await publishOffering(db, admin, o.id);
    const page = await getOfferingPage(db, plain, o.slug);
    expect(page.offering.externalUrl).toBe("https://exemplo.hotmart.host/curso");
    await expect(register(db, provider, plain, { offeringId: o.id }, customer)).rejects.toThrow(/link externo/);
    // Limpar o link volta a inscrição para a plataforma.
    await updateOffering(db, admin, o.id, offeringInput({ externalUrl: "" }));
    await register(db, provider, plain, { offeringId: o.id }, customer);
  });

  it("capa (D-048): só quem administra troca; rascunho só aparece para a equipe; apagar devolve o arquivo", async () => {
    const admin = await userWith(["centauri_admin"]);
    const plain = await userWith();
    const o = await createOffering(db, admin, offeringInput());
    await expect(setOfferingCover(db, plain, o.id, "org-logos/x.png")).rejects.toBeInstanceOf(ForbiddenError);
    expect(await setOfferingCover(db, admin, o.id, "org-logos/capa-1.png")).toBeNull();
    expect(await offeringCoverFor(db, plain, o.slug)).toBeNull();
    expect(await offeringCoverFor(db, admin, o.slug)).toEqual({ path: "org-logos/capa-1.png", public: false });
    await publishOffering(db, admin, o.id);
    expect(await offeringCoverFor(db, plain, o.slug)).toEqual({ path: "org-logos/capa-1.png", public: true });
    // Trocar devolve a anterior; caminho fora do padrão é barrado pelo banco.
    expect(await setOfferingCover(db, admin, o.id, "org-logos/capa-2.webp")).toBe("org-logos/capa-1.png");
    await expect(setOfferingCover(db, admin, o.id, "../segredo.png")).rejects.toThrow();
    expect(await setOfferingCover(db, admin, o.id, null)).toBe("org-logos/capa-2.webp");
    expect(await offeringCoverFor(db, plain, o.slug)).toBeNull();

    const draft = await createOffering(db, admin, offeringInput());
    await setOfferingCover(db, admin, draft.id, "org-logos/capa-3.jpg");
    expect(await deleteDraftOffering(db, admin, draft.id)).toBe("org-logos/capa-3.jpg");
  });

  it("pago: preço só vale com aprovação do superadministrador; filiado paga a condição especial", async () => {
    const admin = await userWith(["centauri_admin"]);
    const superAdmin = await userWith(["super_admin"]);
    const o = await createOffering(db, admin, offeringInput({ price: "100,00", affiliatePrice: "40,00" }));
    expect((await publishOffering(db, admin, o.id)).status).toBe("pending_approval");
    await expect(reviewOfferingPrice(db, admin, o.id, true)).rejects.toBeInstanceOf(ForbiddenError);
    await reviewOfferingPrice(db, superAdmin, o.id, true);
    await expect(updateOffering(db, admin, o.id, offeringInput({ price: "90,00" }))).rejects.toThrow(/aprovado/);
    // Nem direto no banco.
    await expect(db.update(offerings).set({ priceCents: 1 }).where(eq(offerings.id, o.id))).rejects.toThrow();

    const affiliated = await userWith();
    await activeAffiliation({ userId: affiliated.userId! });
    const affiliatedActor = await loadActor(db, affiliated.userId);
    const payer = await userWith();

    await expect(register(db, provider, payer, { offeringId: o.id }, customer)).rejects.toThrow(/forma de pagamento/);
    const full = await register(db, provider, payer, { offeringId: o.id, method: "pix" }, customer);
    const cheap = await register(db, provider, affiliatedActor, { offeringId: o.id, method: "card" }, customer);
    const [p1] = await db.select().from(payments).where(eq(payments.id, full.paymentId!));
    const [p2] = await db.select().from(payments).where(eq(payments.id, cheap.paymentId!));
    expect(p1!.amountCents).toBe(10000);
    expect(p2!.amountCents).toBe(4000);
    expect(p1!.affiliationId).toBeNull();

    // Pagamento simulado confirma a inscrição; outra pessoa não vê o pagamento.
    await expect(getPayment(db, affiliatedActor, full.paymentId!)).rejects.toBeInstanceOf(ForbiddenError);
    await simulatePayment(db, provider, payer, full.paymentId!, "paid");
    const [reg] = await db.select().from(registrations).where(eq(registrations.id, full.registrationId));
    expect(reg!.status).toBe("confirmed");
    const view = await getPayment(db, payer, full.paymentId!);
    expect(view.offering?.title).toBe((await getOfferingAdmin(db, admin, o.id)).offering.title);
    // Inscrição paga não se cancela sozinha: vai pela Central de Suporte.
    await expect(cancelMyRegistration(db, payer, full.registrationId)).rejects.toThrow(/Central de Suporte/);

    // Reembolso (superadministrador) cancela a inscrição.
    await refundPayment(db, provider, superAdmin, { paymentId: full.paymentId!, reason: "Pedido de desistência" });
    const [after] = await db.select().from(registrations).where(eq(registrations.id, full.registrationId));
    expect(after!.status).toBe("cancelled");
  });

  it("presença, encerramento, certificados com validação pública e cancelamento", async () => {
    const admin = await userWith(["centauri_admin"]);
    const o = await createOffering(db, admin, offeringInput({ minAttendancePct: "75" as unknown as number }));
    await publishOffering(db, admin, o.id);
    const start = new Date(Date.now() + 10 * DAY);
    await addSession(db, admin, { offeringId: o.id, title: "Aula 1", startsAt: local(start) });
    await addSession(db, admin, {
      offeringId: o.id,
      title: "Aula 2",
      startsAt: local(new Date(start.getTime() + DAY)),
    });
    const good = await userWith();
    const bad = await userWith();
    const rg = await register(db, provider, good, { offeringId: o.id }, customer);
    const rb = await register(db, provider, bad, { offeringId: o.id }, customer);
    const { sessions } = await getOfferingAdmin(db, admin, o.id);
    await recordAttendance(db, admin, {
      sessionId: sessions[0]!.id,
      presentIds: [rg.registrationId, rb.registrationId],
    });
    await recordAttendance(db, admin, { sessionId: sessions[1]!.id, presentIds: [rg.registrationId] });
    await expect(recordAttendance(db, good, { sessionId: sessions[1]!.id, presentIds: [] })).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    await expect(issueCertificates(db, admin, o.id)).rejects.toThrow(/Encerre/);
    await finishOffering(db, admin, o.id);
    expect((await issueCertificates(db, admin, o.id)).issued).toBe(1);
    expect((await issueCertificates(db, admin, o.id)).issued).toBe(0);

    const mine = await myRegistrations(db, good);
    const code = mine.find((m) => m.offering.id === o.id)!.certificateCode!;
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const v = await verifyCertificate(db, code.toLowerCase().replace(/-/g, " "));
    expect(v).toMatchObject({ code, workloadHours: 8, revokedAt: null });
    expect(await verifyCertificate(db, "AAAA-BBBB-CCCC")).toBeNull();
    expect((await myRegistrations(db, bad)).find((m) => m.offering.id === o.id)!.certificateCode).toBeNull();

    // Download: titular sim, outra pessoa não.
    await getCertificateForDownload(db, good, code);
    await expect(getCertificateForDownload(db, bad, code)).rejects.toThrow(/não encontrado/);

    const csv = await registrationsCsv(db, admin, o.id);
    expect(csv).toContain(code);
    expect(csv).not.toContain("@");

    // Lista do painel conta inscrições e certificados de cada oferta.
    const listed = (await listOfferingsForAdmin(db, admin)).find((r) => r.id === o.id)!;
    expect(listed).toMatchObject({ confirmed: 2, pending: 0, certificates: 1 });
    await expect(listOfferingsForAdmin(db, good)).rejects.toBeInstanceOf(ForbiddenError);

    const [cert] = await db.select().from(certificates).where(eq(certificates.code, code));
    await revokeCertificate(db, admin, { certificateId: cert!.id, reason: "Emitido por engano" });
    expect((await verifyCertificate(db, code))!.revokedAt).not.toBeNull();
    const actions = (await db.select().from(auditLog).where(eq(auditLog.targetId, o.id))).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining(["offering.create", "offering.publish", "offering.finish", "certificate.issue"]),
    );
  });
});

// ---------------------------------------------------------------------------

describe("Selo Centauri", () => {
  async function approvedVersion(superAdmin: Awaited<ReturnType<typeof userWith>>) {
    const v = await createSealVersion(db, superAdmin, {
      title: `Versão de teste ${Math.random().toString(36).slice(2, 6)}`,
      levels: "Bronze = 50\nPrata = 70\nOuro = 85",
      validityMonths: 24,
      divergenceThreshold: 15,
      appealDays: 15,
      retryMonths: 6,
    });
    await saveCriterion(db, superAdmin, {
      versionId: v.id,
      position: 1,
      title: "Organização do clube",
      points: 40,
      mandatory: true,
    });
    await saveCriterion(db, superAdmin, { versionId: v.id, position: 2, title: "Projetos", points: 60 });
    await submitSealVersion(db, superAdmin, v.id);
    await reviewSealVersion(db, superAdmin, v.id, true);
    return v.id;
  }

  it("critérios: administração cadastra, só o superadministrador aprova; versão aprovada não muda", async () => {
    const admin = await userWith(["centauri_admin"]);
    const superAdmin = await userWith(["super_admin"]);
    const v = await createSealVersion(db, admin, {
      title: "Rascunho do admin",
      levels: "Único = 200",
      validityMonths: 24,
      divergenceThreshold: 15,
      appealDays: 15,
      retryMonths: 6,
    });
    await saveCriterion(db, admin, { versionId: v.id, position: 1, title: "Critério A", points: 10 });
    await expect(submitSealVersion(db, admin, v.id)).rejects.toThrow(/somam 10 pontos/);
    await db
      .update(sealCriteriaVersions)
      .set({ levels: [{ name: "Único", minScore: 5 }] })
      .where(eq(sealCriteriaVersions.id, v.id));
    await submitSealVersion(db, admin, v.id);
    await expect(reviewSealVersion(db, admin, v.id, true)).rejects.toBeInstanceOf(ForbiddenError);
    await reviewSealVersion(db, superAdmin, v.id, true);
    expect((await activeSealVersion(db))!.id).toBe(v.id);
    await expect(
      db.insert(sealCriteria).values({ versionId: v.id, position: 2, title: "Novo", points: 5 }),
    ).rejects.toThrow();
    await expect(
      db.update(sealCriteriaVersions).set({ validityMonths: 1 }).where(eq(sealCriteriaVersions.id, v.id)),
    ).rejects.toThrow();
  });

  it("fluxo completo: pedido, conferência, avaliadores sem conflito, desempate, resultado, recurso", async () => {
    const superAdmin = await userWith(["super_admin"]);
    const team = await userWith(["centauri_admin"]);
    await approvedVersion(superAdmin);
    const version = (await activeSealVersion(db))!;
    const [c1, c2] = version.criteria;

    const schoolId = await createOrganization(db, { type: "school" });
    const principalId = await createAuthUser(db);
    await db
      .insert(memberships)
      .values({ organizationId: schoolId, userId: principalId, role: "institutional_admin", status: "active" });
    let principal = await loadActor(db, principalId);

    // Sem filiação institucional, não pede.
    await expect(startApplication(db, principal, schoolId)).rejects.toBeInstanceOf(ForbiddenError);
    await activeAffiliation({ orgId: schoolId });
    principal = await loadActor(db, principalId);
    // Administração Centauri não pede pela escola (matriz).
    await expect(startApplication(db, team, schoolId)).rejects.toBeInstanceOf(ForbiddenError);
    const { id } = await startApplication(db, principal, schoolId);
    await expect(startApplication(db, principal, schoolId)).rejects.toThrow(/em andamento/);

    await expect(submitApplication(db, principal, id)).rejects.toThrow(/obrigatórios/);
    await saveEvidence(db, principal, {
      applicationId: id,
      criterionId: c1!.id,
      description: "Plano anual e reuniões semanais.",
    });
    await saveEvidence(db, principal, {
      applicationId: id,
      criterionId: c2!.id,
      description: "Dois projetos concluídos.",
    });
    await submitApplication(db, principal, id);
    await expect(
      saveEvidence(db, principal, { applicationId: id, criterionId: c1!.id, description: "x" }),
    ).rejects.toThrow(/não pode ser alterado/);

    // Conferência: devolve e depois aceita.
    await screenApplication(db, team, { id, accept: false, note: "Anexe o plano anual." });
    await saveEvidence(db, principal, { applicationId: id, criterionId: c1!.id, description: "Plano anual anexado." });
    await submitApplication(db, principal, id);
    await screenApplication(db, team, { id, accept: true });

    // Avaliadores: membro da escola não pode; designados sem conflito podem.
    const insider = await userWith(["centauri_admin"]);
    await db
      .insert(memberships)
      .values({ organizationId: schoolId, userId: insider.userId!, role: "teacher", status: "active" });
    await setEvaluator(db, superAdmin, insider.userId!, true);
    await expect(assignEvaluator(db, team, { applicationId: id, evaluatorId: insider.userId! })).rejects.toThrow(
      /Não pode avaliar/,
    );
    const notDesignated = await userWith(["centauri_admin"]);
    await expect(assignEvaluator(db, team, { applicationId: id, evaluatorId: notDesignated.userId! })).rejects.toThrow(
      /Não pode avaliar/,
    );
    await expect(setEvaluator(db, team, notDesignated.userId!, true)).rejects.toBeInstanceOf(ForbiddenError);
    const plainUser = await userWith();
    await expect(setEvaluator(db, superAdmin, plainUser.userId!, true)).rejects.toThrow(/administração Centauri/);

    const evals = [];
    for (let i = 0; i < 4; i++) {
      const e = await userWith(["centauri_admin"]);
      await setEvaluator(db, superAdmin, e.userId!, true);
      evals.push(await loadActor(db, e.userId));
    }
    const [e1, e2, e3, e4] = evals as [typeof principal, typeof principal, typeof principal, typeof principal];
    await assignEvaluator(db, team, { applicationId: id, evaluatorId: e1.userId! });
    await assignEvaluator(db, team, { applicationId: id, evaluatorId: e2.userId! });
    await expect(assignEvaluator(db, team, { applicationId: id, evaluatorId: e3.userId! })).rejects.toThrow(/Aguarde/);

    const reviewOf = async (who: typeof principal) =>
      (
        await db
          .select()
          .from(sealReviews)
          .where(and(eq(sealReviews.applicationId, id), eq(sealReviews.evaluatorId, who.userId!)))
      )[0]!;

    // Sem declarar conflito, o avaliador não vê evidências nem dá nota.
    expect((await getApplication(db, e1, id)).evidence).toHaveLength(0);
    const r1 = await reviewOf(e1);
    await expect(saveReview(db, e1, { reviewId: r1.id, scores: {}, submit: false })).rejects.toThrow(/conflito/);
    await declareNoConflict(db, e1, r1.id);
    expect((await getApplication(db, e1, id)).evidence.length).toBe(2);
    // Envio incompleto vira rascunho.
    await expect(
      saveReview(db, e1, { reviewId: r1.id, scores: { [c1!.id]: 2 }, opinion: "", submit: true }),
    ).rejects.toThrow(/Rascunho salvo/);
    await saveReview(db, e1, {
      reviewId: r1.id,
      scores: { [c1!.id]: 2, [c2!.id]: 2 },
      opinion: "Clube muito bem organizado e com projetos sólidos.",
      submit: true,
    }); // 100
    const r2 = await reviewOf(e2);
    await declareNoConflict(db, e2, r2.id);
    await saveReview(db, e2, {
      reviewId: r2.id,
      scores: { [c1!.id]: 2, [c2!.id]: 1 },
      opinion: "Organização plena, projetos ainda parciais.",
      submit: true,
    }); // 70
    // A escola não vê notas individuais nem quem avaliou.
    const schoolView = await getApplication(db, principal, id);
    expect(schoolView.reviews).toHaveLength(0);
    expect(schoolView.viewer).toBe("school");

    // Divergência de 30 > 15: precisa de terceiro avaliador.
    const p = await previewResult(db, team, id);
    expect(p.ready).toBe(false);
    await expect(decideApplication(db, team, { id, opinion: "Parecer consolidado de teste." })).rejects.toThrow(
      /terceiro/,
    );
    await assignEvaluator(db, team, { applicationId: id, evaluatorId: e3.userId! });
    const r3 = await reviewOf(e3);
    await declareNoConflict(db, e3, r3.id);
    await saveReview(db, e3, {
      reviewId: r3.id,
      scores: { [c1!.id]: 2, [c2!.id]: 1 },
      opinion: "Concordo com a avaliação de projetos parciais.",
      submit: true,
    }); // 70 → valem 70 e 70
    await decideApplication(db, team, { id, opinion: "Clube consolidado; projetos podem avançar." });
    const [app] = await db.select().from(sealApplications).where(eq(sealApplications.id, id));
    expect(app).toMatchObject({ status: "decided", score: 70, level: "Prata" });
    const [award] = await db.select().from(sealAwards).where(eq(sealAwards.applicationId, id));
    expect(award!.status).toBe("active");
    expect((await verifyAward(db, award!.code))!.level).toBe("Prata");

    // Recurso: só a escola; avaliador do recurso não pode ser quem já avaliou.
    await expect(
      appealApplication(db, team, { id, text: "Recurso da equipe, que não pode recorrer." }),
    ).rejects.toThrow(/recurso/);
    await appealApplication(db, principal, {
      id,
      text: "Os projetos foram concluídos; pedimos revisão do critério 2.",
    });
    await expect(assignEvaluator(db, team, { applicationId: id, evaluatorId: e1.userId! })).rejects.toThrow(
      /já avaliou/,
    );
    await assignEvaluator(db, team, { applicationId: id, evaluatorId: e4.userId! });
    const r4 = await reviewOf(e4);
    await declareNoConflict(db, e4, r4.id);
    await saveReview(db, e4, {
      reviewId: r4.id,
      scores: { [c1!.id]: 2, [c2!.id]: 2 },
      opinion: "Recurso procedente: projetos concluídos e documentados.",
      submit: true,
    });
    await decideApplication(db, team, { id, opinion: "Recurso aceito: nível revisto." });
    const [closed] = await db.select().from(sealApplications).where(eq(sealApplications.id, id));
    expect(closed).toMatchObject({ status: "closed", level: "Ouro" });
    expect((await verifyAward(db, award!.code))!.level).toBe("Ouro");

    // Suspensão pela equipe aparece na verificação pública.
    await setAwardStatus(db, team, { awardId: award!.id, status: "suspended", reason: "Clube parado no semestre." });
    expect((await verifyAward(db, award!.code))!.status).toBe("suspended");

    const kinds = (await db.select().from(sealHistory).where(eq(sealHistory.applicationId, id))).map((h) => h.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        "created",
        "submitted",
        "returned",
        "resubmitted",
        "accepted",
        "decided",
        "appealed",
        "appeal.decided",
      ]),
    );
    await expect(db.delete(sealHistory).where(eq(sealHistory.applicationId, id))).rejects.toThrow();
  });
});
