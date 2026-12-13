/**
 * D-046: Defesa Planetária (banco + serviços): campanhas, inscrição, validação,
 * XP, conquistas, detecções, certificados, ranking e permissões.
 */
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  asteroidCampaigns,
  asteroidParticipants,
  asteroidSettings,
  asteroidTrainingVideos,
  asteroidXpTransactions,
  minorAccounts,
  platformRoles,
} from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import { ForbiddenError } from "@/modules/permissions";
import {
  achievementGallery,
  addParticipant,
  applyToCampaign,
  completeVideo,
  evaluateAchievements,
  getCampaignAdmin,
  getCampaignCertificateForDownload,
  getPublishedCampaign,
  groupCampaigns,
  issueCertificate,
  issueCertificatesForCampaign,
  listPublishedCampaigns,
  markParticipant,
  memberStats,
  ranking,
  registerActivity,
  decideActivity,
  revokeCertificate,
  saveCampaign,
  saveDetection,
  saveVideo,
  setManualAchievement,
  setRankingPreference,
  totals,
  updateParticipant,
  validateDetection,
  verifyCampaignCertificate,
  type CampaignInput,
} from "@/modules/planetary-defense";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();

const sp = (s: string) => new Date(`${s}-03:00`);
const emailOf = (id: string) => `teste-${id}@exemplo.test`;

async function userWith(roles: ("centauri_admin" | "super_admin")[] = []) {
  const id = await createAuthUser(db);
  for (const role of roles) await db.insert(platformRoles).values({ userId: id, role });
  return loadActor(db, id);
}

function campaignInput(over: Partial<CampaignInput> = {}): CampaignInput {
  const slug = `teste-${randomUUID().slice(0, 8)}`;
  return {
    slug,
    number: "",
    year: 2030,
    title: `Campanha de teste ${slug}`,
    registrationStartsOn: "2030-01-10",
    registrationEndsOn: "2030-01-20",
    startsOn: "2030-02-01",
    endsOn: "2030-02-25",
    registrationMode: "internal",
    registrationUrl: "",
    published: true,
    ...over,
  } as CampaignInput;
}

let admin: Awaited<ReturnType<typeof userWith>>;
let campaignId: string;

beforeAll(async () => {
  admin = await userWith(["centauri_admin"]);
  campaignId = await saveCampaign(db, admin, null, campaignInput());
});
afterAll(async () => {
  await db.update(asteroidSettings).set({ rankingEnabled: false });
  await close();
});

describe("campanhas iniciais (dados do Rodrigo, 13/12/2026)", () => {
  it("três campanhas publicadas com os números da Campanha 01", async () => {
    const list = await listPublishedCampaigns(db, sp("2026-12-13T10:00"));
    const c1 = list.find((c) => c.slug === "campanha-01-2026")!;
    expect(c1).toMatchObject({ status: "completed", teamsCount: 10, participantsCount: 40, preliminaryCount: 8 });
    expect(list.find((c) => c.slug === "campanha-02-2027")!.status).toBe("awaiting_registration");
    expect(list.find((c) => c.slug === "campanha-03-2027")!.status).toBe("awaiting_registration");
    const g = groupCampaigns(
      list.filter((c) => c.slug.startsWith("campanha-")),
      sp("2026-12-13T10:00"),
    );
    expect(g.next?.slug).toBe("campanha-02-2027");
    expect(g.past.map((c) => c.slug)).toEqual(["campanha-01-2026"]);
  });

  it("detalhes públicos sem nomes de participantes", async () => {
    const page = await getPublishedCampaign(db, "campanha-01-2026");
    expect(page?.campaign.resultsSummary).toMatch(/preliminares/);
    expect(JSON.stringify(page)).not.toMatch(/fullName|full_name|email/);
    expect(totals(page ? [page.campaign] : []).preliminary).toBe(8);
  });

  it("campanha não publicada não aparece", async () => {
    const id = await saveCampaign(db, admin, null, campaignInput({ published: false }));
    const [row] = await db.select().from(asteroidCampaigns).where(eq(asteroidCampaigns.id, id));
    expect(await getPublishedCampaign(db, row!.slug)).toBeNull();
  });
});

describe("permissões", () => {
  it("só a administração Centauri gerencia", async () => {
    const someone = await userWith();
    await expect(saveCampaign(db, someone, null, campaignInput())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getCampaignAdmin(db, someone, campaignId)).rejects.toBeInstanceOf(ForbiddenError);
    const participantId = await addParticipant(db, admin, { campaignId, fullName: "Fulano de Tal" });
    await expect(markParticipant(db, someone, { id: participantId, mark: "validated" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(issueCertificate(db, someone, participantId)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("lançamentos de XP não podem ser alterados nem apagados", async () => {
    const u = await userWith();
    await db.insert(asteroidXpTransactions).values({ userId: u.userId!, points: 5, reason: "teste" });
    await expect(
      db.update(asteroidXpTransactions).set({ points: 999 }).where(eq(asteroidXpTransactions.userId, u.userId!)),
    ).rejects.toThrow();
    await expect(
      db.delete(asteroidXpTransactions).where(eq(asteroidXpTransactions.userId, u.userId!)),
    ).rejects.toThrow();
  });
});

describe("inscrição pelo site", () => {
  it("só no período de inscrições", async () => {
    const u = await userWith();
    await expect(applyToCampaign(db, u, { campaignId, fullName: "Ana Souza" }, sp("2029-12-01T10:00"))).rejects.toThrow(
      /não estão abertas/,
    );
    const id = await applyToCampaign(db, u, { campaignId, fullName: "Ana Souza" }, sp("2030-01-15T10:00"));
    const [p] = await db.select().from(asteroidParticipants).where(eq(asteroidParticipants.id, id));
    expect(p).toMatchObject({ status: "applied", userId: u.userId, fullName: "Ana Souza" });
    await expect(applyToCampaign(db, u, { campaignId, fullName: "Ana Souza" }, sp("2030-01-15T10:00"))).rejects.toThrow(
      /já tem uma inscrição/,
    );
  });

  it("menor de idade (modo leitor) também pode se inscrever", async () => {
    const u = await userWith();
    const birth = `${new Date().getUTCFullYear() - 16}-01-01`;
    await db.insert(minorAccounts).values({ userId: u.userId!, birthDate: birth, guardianEmail: emailOf("resp") });
    const minor = await loadActor(db, u.userId!);
    expect(minor.ageBand).toBe("teen");
    await expect(
      applyToCampaign(db, minor, { campaignId, fullName: "Bia Menor" }, sp("2030-01-15T10:00")),
    ).resolves.toBeTypeOf("string");
  });
});

describe("validação, XP e conquistas", () => {
  it("vídeo concluído pontua uma vez e desbloqueia Primeiro Contato", async () => {
    const u = await userWith();
    const videoId = await saveVideo(db, admin, null, {
      title: "Treino de teste",
      youtube: "https://youtu.be/dQw4w9WgXcQ",
      position: "5",
      published: true,
      xpRuleKey: "training_intro",
    });
    const first = await completeVideo(db, u, videoId);
    expect(first.points).toBe(50);
    expect(first.achievements).toContain("Primeiro Contato");
    const again = await completeVideo(db, u, videoId);
    expect(again.points).toBe(0);
    expect((await memberStats(db, u.userId!)).xpTotal).toBe(50);
    await db.update(asteroidTrainingVideos).set({ published: false }).where(eq(asteroidTrainingVideos.id, videoId));
  });

  it("participação: aceitar, validar, concluir; XP de cada etapa uma vez", async () => {
    const u = await userWith();
    const pid = await addParticipant(db, admin, { campaignId, fullName: "Caio Lima", email: emailOf(u.userId!) });
    await markParticipant(db, admin, { id: pid, mark: "validated" });
    await markParticipant(db, admin, { id: pid, mark: "validated" });
    await markParticipant(db, admin, { id: pid, mark: "completed" });
    const stats = await memberStats(db, u.userId!);
    expect(stats.xpTotal).toBe(150);
    expect(stats.campaignsValidated).toBe(1);
    const gallery = await achievementGallery(db, u.userId!);
    const unlocked = gallery.filter((a) => a.unlockedAt).map((a) => a.name);
    expect(unlocked).toEqual(expect.arrayContaining(["Olhos no Céu", "Caçador de Asteroides"]));
    expect(unlocked).not.toContain("Pesquisador Centauri");
  });

  it("não valida inscrição ainda não aceita", async () => {
    const u = await userWith();
    const id = await applyToCampaign(db, u, { campaignId, fullName: "Davi Rocha" }, sp("2030-01-15T10:00"));
    await expect(markParticipant(db, admin, { id, mark: "validated" })).rejects.toThrow(/Aceite a inscrição/);
    await updateParticipant(db, admin, { id, fullName: "Davi Rocha", status: "active" });
    await markParticipant(db, admin, { id, mark: "validated" });
  });

  it("detecção só pontua depois da validação da coordenação", async () => {
    const u = await userWith();
    const pid = await addParticipant(db, admin, { campaignId, fullName: "Eva Reis", email: emailOf(u.userId!) });
    const detectionId = await saveDetection(db, admin, null, {
      campaignId,
      designation: `T${Date.now().toString().slice(-6)}`,
      status: "preliminary",
      participantIds: [pid],
    });
    expect((await memberStats(db, u.userId!)).xpTotal).toBe(0);
    await validateDetection(db, admin, detectionId);
    const stats = await memberStats(db, u.userId!);
    expect(stats.detectionsValidated).toBe(1);
    expect(stats.xpTotal).toBe(40);
    const names = (await achievementGallery(db, u.userId!)).filter((a) => a.unlockedAt).map((a) => a.name);
    expect(names).toContain("Contribuidor Científico");
    await expect(validateDetection(db, admin, detectionId)).rejects.toThrow(/já validada/);
  });

  it("atividade pendente só pontua quando validada", async () => {
    const u = await userWith();
    const pid = await addParticipant(db, admin, { campaignId, fullName: "Gil Prado", email: emailOf(u.userId!) });
    const activityId = await registerActivity(db, admin, {
      participantId: pid,
      ruleKey: "guided_activity",
      description: "Oficina de astrometria",
      validateNow: false,
    });
    expect((await memberStats(db, u.userId!)).xpTotal).toBe(0);
    await decideActivity(db, admin, { id: activityId, approve: true });
    expect((await memberStats(db, u.userId!)).xpTotal).toBe(30);
  });

  it("conquista manual só pela coordenação; nunca automática", async () => {
    const u = await userWith();
    await evaluateAchievements(db, u.userId!);
    const gallery = await achievementGallery(db, u.userId!);
    const elite = gallery.find((a) => a.key === "tripulacao_de_elite")!;
    expect(elite.unlockedAt).toBeNull();
    await expect(
      setManualAchievement(db, u, { userId: u.userId!, achievementId: elite.id, grant: true }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await setManualAchievement(db, admin, { userId: u.userId!, achievementId: elite.id, grant: true });
    expect((await achievementGallery(db, u.userId!)).find((a) => a.id === elite.id)!.unlockedAt).not.toBeNull();
  });
});

describe("certificados", () => {
  it("exigem participação validada; lote; validação pública; revogação", async () => {
    const owner = await userWith();
    const other = await userWith();
    const cid = await saveCampaign(db, admin, null, campaignInput());
    const validated = await addParticipant(db, admin, {
      campaignId: cid,
      fullName: "Helena Castro",
      email: emailOf(owner.userId!),
    });
    const notValidated = await addParticipant(db, admin, { campaignId: cid, fullName: "Igor Nunes" });
    await expect(issueCertificate(db, admin, validated)).rejects.toThrow(/validar a participação/);
    await markParticipant(db, admin, { id: validated, mark: "validated" });
    expect(await issueCertificatesForCampaign(db, admin, cid)).toBe(1);
    expect(await issueCertificatesForCampaign(db, admin, cid)).toBe(0);
    await expect(issueCertificate(db, admin, notValidated)).rejects.toThrow(/validar a participação/);

    const page = await getCampaignAdmin(db, admin, cid);
    const row = page!.participants.find((p) => p.participant.id === validated)!;
    const code = row.certificateCode!;
    const pub = await verifyCampaignCertificate(db, code.toLowerCase().replaceAll("-", ""));
    expect(pub).toMatchObject({ code, holderName: "Helena Castro", revokedAt: null });
    expect(pub!.partnerLine).toMatch(/IASC/);
    expect(Object.keys(pub!)).not.toContain("participantId");

    await expect(getCampaignCertificateForDownload(db, owner, code)).resolves.toMatchObject({ code });
    await expect(getCampaignCertificateForDownload(db, other, code)).rejects.toThrow(/não encontrado/);

    await revokeCertificate(db, admin, { certificateId: row.certificateId!, reason: "Teste de revogação" });
    expect((await verifyCampaignCertificate(db, code))!.revokedAt).not.toBeNull();
    // Reemissão gera código novo.
    const again = await issueCertificate(db, admin, validated);
    expect(again).not.toBe(code);
  });
});

describe("ranking", () => {
  it("desligado por padrão; ligado, menores e quem prefere ficam reservados", async () => {
    const viewer = await userWith();
    expect(await ranking(db, viewer)).toBeNull();
    await db.update(asteroidSettings).set({ rankingEnabled: true });

    const adult = await userWith();
    const shy = await userWith();
    const minorUser = await userWith();
    await db.insert(minorAccounts).values({
      userId: minorUser.userId!,
      birthDate: `${new Date().getUTCFullYear() - 16}-01-01`,
      guardianEmail: emailOf("resp2"),
    });
    for (const u of [adult, shy, minorUser])
      await db.insert(asteroidXpTransactions).values({ userId: u.userId!, points: 9000, reason: "teste ranking" });
    await setRankingPreference(db, shy, false);

    const r = (await ranking(db, viewer, 500))!;
    const byXp = r.individuals.filter((i) => i.xp >= 9000);
    expect(byXp).toHaveLength(3);
    expect(byXp.filter((i) => i.name === null)).toHaveLength(2);
    // Limpa para não pesar em outros testes.
    for (const u of [adult, shy, minorUser])
      await db
        .execute(sql`alter table public.asteroid_xp_transactions disable trigger asteroid_xp_no_update`)
        .then(() =>
          db
            .delete(asteroidXpTransactions)
            .where(
              and(eq(asteroidXpTransactions.userId, u.userId!), eq(asteroidXpTransactions.reason, "teste ranking")),
            ),
        );
    await db.execute(sql`alter table public.asteroid_xp_transactions enable trigger asteroid_xp_no_update`);
  });
});
