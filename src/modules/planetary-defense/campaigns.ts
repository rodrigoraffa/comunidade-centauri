import { and, asc, count, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import {
  ASTEROID_CAMPAIGN_STATUSES,
  ASTEROID_DETECTION_STATUSES,
  ASTEROID_PARTICIPANT_STATUSES,
  ASTEROID_REGISTRATION_MODES,
  asteroidCampaignMilestones,
  asteroidCampaigns,
  asteroidCertificates,
  asteroidDetectionCredits,
  asteroidDetections,
  asteroidParticipants,
  asteroidSettings,
  asteroidTeams,
  authUsers,
  organizations,
  profiles,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { notify, platformTeamIds } from "@/modules/notifications";
import { authorize, type Actor } from "@/modules/permissions";
import { awardDetectionXp, awardRuleXp, evaluateAchievements } from "./gamification";
import { campaignStatus, canApplyNow, type CampaignStatus } from "./rules";

/**
 * Campanhas de busca por asteroides (D-046). Leitura pública só de campanhas
 * publicadas e de números agregados; nomes de participantes nunca aparecem em
 * páginas públicas. Toda escrita da coordenação exige `planetary.manage`.
 */

const uuid = z.uuid("Registro não encontrado.");
const httpsUrl = z
  .string()
  .trim()
  .max(500, "Use no máximo 500 caracteres.")
  .refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), "Informe um endereço que comece com https://.")
  .default("");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const optionalDay = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Data inválida.")
  .default("");
const optionalCount = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{1,6}$/.test(v), "Use um número inteiro (ou deixe vazio).")
  .default("");

const toNull = (v: string) => (v === "" ? null : v);
const toIntOrNull = (v: string) => (v === "" ? null : Number(v));

// ---------------------------------------------------------------------------
// Configurações (textos institucionais, logo do parceiro, ranking)
// ---------------------------------------------------------------------------

export async function getSettings(db: Db) {
  const [row] = await db.select().from(asteroidSettings);
  if (!row) throw new Error("Configurações da Defesa Planetária ausentes (migração 20261213000200).");
  return row;
}

const settingsSchema = z.object({
  title: z.string().trim().min(3, "Título muito curto.").max(80, "Use no máximo 80 caracteres."),
  tagline: z.string().trim().min(3, "Texto muito curto.").max(300, "Use no máximo 300 caracteres."),
  heroSubtitle: z.string().trim().min(3, "Texto muito curto.").max(300, "Use no máximo 300 caracteres."),
  description: z.string().trim().min(3, "Texto muito curto.").max(5000, "Use no máximo 5.000 caracteres."),
  highlight: z.string().trim().min(3, "Texto muito curto.").max(200, "Use no máximo 200 caracteres."),
  partnershipTitle: z.string().trim().min(3, "Texto muito curto.").max(200, "Use no máximo 200 caracteres."),
  partnershipSubtitle: z.string().trim().min(3, "Texto muito curto.").max(200, "Use no máximo 200 caracteres."),
  howToParticipate: z.string().trim().max(5000, "Use no máximo 5.000 caracteres."),
  partnerLogoAlt: z.string().trim().max(120, "Use no máximo 120 caracteres."),
  rankingEnabled: z.boolean(),
});
export type SettingsInput = z.input<typeof settingsSchema>;

export async function saveSettings(db: Db, actor: Actor, input: SettingsInput) {
  authorize(actor, "planetary.manage");
  const data = parseInput(settingsSchema, input);
  await db.transaction(async (tx) => {
    await tx
      .update(asteroidSettings)
      .set({ ...data, updatedBy: actor.userId })
      .where(eq(asteroidSettings.id, 1));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.settings.update",
      targetType: "asteroid_settings",
      details: { rankingEnabled: data.rankingEnabled },
    });
  });
}

export async function setPartnerLogoPath(db: Db, actor: Actor, path: string | null) {
  authorize(actor, "planetary.manage");
  const before = await getSettings(db);
  await db.transaction(async (tx) => {
    await tx
      .update(asteroidSettings)
      .set({ partnerLogoPath: path, updatedBy: actor.userId })
      .where(eq(asteroidSettings.id, 1));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: path ? "planetary.partner_logo.set" : "planetary.partner_logo.remove",
      targetType: "asteroid_settings",
    });
  });
  return before.partnerLogoPath;
}

// ---------------------------------------------------------------------------
// Leitura pública
// ---------------------------------------------------------------------------

type CampaignRow = typeof asteroidCampaigns.$inferSelect;

export interface CampaignCard extends CampaignRow {
  status: CampaignStatus;
  teamsCount: number;
  participantsCount: number;
  preliminaryCount: number;
  provisionalCount: number;
}

/** Junta números informados pela coordenação com os contados do cadastro. */
async function withCounts(db: Db, rows: CampaignRow[], now: Date): Promise<CampaignCard[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [teams, people, detections] = await Promise.all([
    db
      .select({ id: asteroidTeams.campaignId, n: count() })
      .from(asteroidTeams)
      .where(inArray(asteroidTeams.campaignId, ids))
      .groupBy(asteroidTeams.campaignId),
    db
      .select({ id: asteroidParticipants.campaignId, n: count() })
      .from(asteroidParticipants)
      .where(and(inArray(asteroidParticipants.campaignId, ids), eq(asteroidParticipants.status, "active")))
      .groupBy(asteroidParticipants.campaignId),
    db
      .select({
        id: asteroidDetections.campaignId,
        preliminary: sql<number>`count(*) filter (where ${asteroidDetections.status} <> 'not_confirmed')::int`,
        provisional: sql<number>`count(*) filter (where ${asteroidDetections.status} = 'provisional')::int`,
      })
      .from(asteroidDetections)
      .where(inArray(asteroidDetections.campaignId, ids))
      .groupBy(asteroidDetections.campaignId),
  ]);
  const t = new Map(teams.map((r) => [r.id, r.n]));
  const p = new Map(people.map((r) => [r.id, r.n]));
  const d = new Map(detections.map((r) => [r.id, r]));
  return rows.map((r) => ({
    ...r,
    status: campaignStatus(r, now),
    teamsCount: r.publicTeamsCount ?? t.get(r.id) ?? 0,
    participantsCount: r.publicParticipantsCount ?? p.get(r.id) ?? 0,
    preliminaryCount: r.preliminaryDetectionsCount ?? d.get(r.id)?.preliminary ?? 0,
    provisionalCount: r.provisionalDetectionsCount ?? d.get(r.id)?.provisional ?? 0,
  }));
}

export async function listPublishedCampaigns(db: Db, now: Date = new Date()) {
  const rows = await db
    .select()
    .from(asteroidCampaigns)
    .where(eq(asteroidCampaigns.published, true))
    .orderBy(asc(asteroidCampaigns.startsOn));
  return withCounts(db, rows, now);
}

/** Totais de todas as campanhas publicadas (indicadores da página). */
export function totals(cards: readonly CampaignCard[]) {
  const done = cards.filter((c) => c.status !== "cancelled");
  return {
    campaigns: done.filter((c) => c.status === "completed").length,
    teams: done.reduce((s, c) => s + c.teamsCount, 0),
    participants: done.reduce((s, c) => s + c.participantsCount, 0),
    preliminary: done.reduce((s, c) => s + c.preliminaryCount, 0),
  };
}

export async function getPublishedCampaign(db: Db, slug: string, now: Date = new Date()) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const [row] = await db
    .select()
    .from(asteroidCampaigns)
    .where(and(eq(asteroidCampaigns.slug, slug), eq(asteroidCampaigns.published, true)));
  if (!row) return null;
  const [card] = await withCounts(db, [row], now);
  const [milestones, teams, detections] = await Promise.all([
    db
      .select()
      .from(asteroidCampaignMilestones)
      .where(eq(asteroidCampaignMilestones.campaignId, row.id))
      .orderBy(asc(asteroidCampaignMilestones.startsOn)),
    // Só nome, instituição e cidade da equipe; nada de nomes de participantes.
    db
      .select({
        id: asteroidTeams.id,
        name: asteroidTeams.name,
        institution: asteroidTeams.institution,
        city: asteroidTeams.city,
        organizationName: organizations.name,
        organizationSlug: organizations.slug,
        members: sql<number>`(select count(*)::int from public.asteroid_participants p where p.team_id = ${asteroidTeams.id} and p.status = 'active')`,
      })
      .from(asteroidTeams)
      .leftJoin(organizations, eq(organizations.id, asteroidTeams.organizationId))
      .where(eq(asteroidTeams.campaignId, row.id))
      .orderBy(asc(asteroidTeams.name)),
    db
      .select({
        id: asteroidDetections.id,
        designation: asteroidDetections.designation,
        observedOn: asteroidDetections.observedOn,
        status: asteroidDetections.status,
        teamName: asteroidTeams.name,
      })
      .from(asteroidDetections)
      .leftJoin(asteroidTeams, eq(asteroidTeams.id, asteroidDetections.teamId))
      .where(eq(asteroidDetections.campaignId, row.id))
      .orderBy(asc(asteroidDetections.designation)),
  ]);
  return { campaign: card!, milestones, teams, detections };
}

/** Participações do usuário (todas as campanhas), com equipe e certificado. */
export async function myParticipations(db: Db, userId: string, now: Date = new Date()) {
  const rows = await db
    .select({
      participant: asteroidParticipants,
      campaign: asteroidCampaigns,
      teamName: asteroidTeams.name,
      certificateCode: asteroidCertificates.code,
      certificateRevoked: asteroidCertificates.revokedAt,
    })
    .from(asteroidParticipants)
    .innerJoin(asteroidCampaigns, eq(asteroidCampaigns.id, asteroidParticipants.campaignId))
    .leftJoin(asteroidTeams, eq(asteroidTeams.id, asteroidParticipants.teamId))
    .leftJoin(asteroidCertificates, eq(asteroidCertificates.participantId, asteroidParticipants.id))
    .where(eq(asteroidParticipants.userId, userId))
    .orderBy(desc(asteroidCampaigns.startsOn));
  return rows.map((r) => ({ ...r, status: campaignStatus(r.campaign, now) }));
}

export async function myParticipationIn(db: Db, userId: string, campaignId: string) {
  const [row] = await db
    .select({ participant: asteroidParticipants, teamName: asteroidTeams.name })
    .from(asteroidParticipants)
    .leftJoin(asteroidTeams, eq(asteroidTeams.id, asteroidParticipants.teamId))
    .where(and(eq(asteroidParticipants.userId, userId), eq(asteroidParticipants.campaignId, campaignId)));
  return row ?? null;
}

// ---------------------------------------------------------------------------
// Inscrição pelo site
// ---------------------------------------------------------------------------

const applySchema = z.object({
  campaignId: uuid,
  fullName: z
    .string()
    .trim()
    .min(3, "Informe o nome completo (vai no certificado).")
    .max(120, "Use no máximo 120 caracteres."),
  note: z.string().trim().max(1000, "Use no máximo 1.000 caracteres.").default(""),
});

/**
 * Pedido de inscrição na campanha (período de inscrições, modo interno). A
 * coordenação aceita, define a equipe e depois valida a participação ativa.
 */
export async function applyToCampaign(db: Db, actor: Actor, input: z.input<typeof applySchema>, now = new Date()) {
  authorize(actor, "planetary.campaign.apply");
  const data = parseInput(applySchema, input);
  return db.transaction(async (tx) => {
    const [c] = await tx
      .select()
      .from(asteroidCampaigns)
      .where(and(eq(asteroidCampaigns.id, data.campaignId), eq(asteroidCampaigns.published, true)));
    if (!c) throw new DomainError("not_found", "Campanha não encontrada.");
    if (!canApplyNow(c, now)) throw new DomainError("closed", "As inscrições desta campanha não estão abertas.");
    const [existing] = await tx
      .select({ id: asteroidParticipants.id, status: asteroidParticipants.status })
      .from(asteroidParticipants)
      .where(and(eq(asteroidParticipants.campaignId, c.id), eq(asteroidParticipants.userId, actor.userId!)));
    if (existing && existing.status !== "withdrawn")
      throw new DomainError("conflict", "Você já tem uma inscrição nesta campanha.");
    const values = {
      fullName: data.fullName,
      applicationNote: data.note,
      status: "applied" as const,
    };
    const [row] = existing
      ? await tx
          .update(asteroidParticipants)
          .set(values)
          .where(eq(asteroidParticipants.id, existing.id))
          .returning({ id: asteroidParticipants.id })
      : await tx
          .insert(asteroidParticipants)
          .values({ ...values, campaignId: c.id, userId: actor.userId, createdBy: actor.userId })
          .returning({ id: asteroidParticipants.id });
    await notify(tx, await platformTeamIds(tx, ["centauri_admin", "super_admin"]), {
      kind: "planetary.application",
      title: `Nova inscrição: ${c.title}`,
      link: `/admin/defesa-planetaria/campanhas/${c.id}#participantes`,
    });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.campaign.apply",
      targetType: "asteroid_participant",
      targetId: row!.id,
    });
    return row!.id;
  });
}

/** Desistir da inscrição ainda não aceita. */
export async function withdrawApplication(db: Db, actor: Actor, campaignId: string) {
  authorize(actor, "planetary.campaign.apply");
  if (!uuid.safeParse(campaignId).success) throw new DomainError("not_found", "Inscrição não encontrada.");
  const done = await db
    .update(asteroidParticipants)
    .set({ status: "withdrawn" })
    .where(
      and(
        eq(asteroidParticipants.campaignId, campaignId),
        eq(asteroidParticipants.userId, actor.userId!),
        eq(asteroidParticipants.status, "applied"),
      ),
    )
    .returning({ id: asteroidParticipants.id });
  if (done.length === 0) throw new DomainError("not_found", "Só é possível desistir de inscrição ainda em análise.");
}

// ---------------------------------------------------------------------------
// Administração: campanhas
// ---------------------------------------------------------------------------

export async function listCampaignsForAdmin(db: Db, actor: Actor, now = new Date()) {
  authorize(actor, "planetary.manage");
  const rows = await db.select().from(asteroidCampaigns).orderBy(desc(asteroidCampaigns.startsOn));
  const cards = await withCounts(db, rows, now);
  const pending = await db
    .select({ id: asteroidParticipants.campaignId, n: count() })
    .from(asteroidParticipants)
    .where(eq(asteroidParticipants.status, "applied"))
    .groupBy(asteroidParticipants.campaignId);
  const p = new Map(pending.map((r) => [r.id, r.n]));
  return cards.map((c) => ({ ...c, pendingApplications: p.get(c.id) ?? 0 }));
}

const campaignSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use letras minúsculas, números e hífens (ex.: campanha-04-2028).")
      .max(80, "Use no máximo 80 caracteres."),
    number: optionalCount,
    year: z.coerce.number().int().min(2000, "Ano inválido.").max(2200, "Ano inválido."),
    title: z.string().trim().min(3, "Título muito curto.").max(200, "Use no máximo 200 caracteres."),
    summary: z.string().trim().max(500, "Use no máximo 500 caracteres.").default(""),
    about: z.string().trim().max(10000, "Use no máximo 10.000 caracteres.").default(""),
    registrationStartsOn: optionalDay,
    registrationEndsOn: optionalDay,
    startsOn: day,
    endsOn: day,
    statusOverride: z.enum(["", ...ASTEROID_CAMPAIGN_STATUSES]).default(""),
    registrationMode: z.enum(ASTEROID_REGISTRATION_MODES, { error: "Escolha a forma de inscrição." }),
    registrationUrl: httpsUrl,
    participationInfo: z.string().trim().max(5000, "Use no máximo 5.000 caracteres.").default(""),
    publicTeamsCount: optionalCount,
    publicParticipantsCount: optionalCount,
    preliminaryDetectionsCount: optionalCount,
    provisionalDetectionsCount: optionalCount,
    resultsSummary: z.string().trim().max(5000, "Use no máximo 5.000 caracteres.").default(""),
    certificatesInfo: z.string().trim().max(3000, "Use no máximo 3.000 caracteres.").default(""),
    workloadHours: optionalCount,
    certificateTemplateId: z
      .string()
      .trim()
      .refine((v) => v === "" || uuid.safeParse(v).success, "Modelo inválido.")
      .default(""),
    published: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.endsOn < v.startsOn)
      ctx.addIssue({ code: "custom", path: ["endsOn"], message: "O fim precisa ser depois do início." });
    const a = v.registrationStartsOn;
    const b = v.registrationEndsOn;
    if ((a === "") !== (b === ""))
      ctx.addIssue({
        code: "custom",
        path: [a === "" ? "registrationStartsOn" : "registrationEndsOn"],
        message: "Informe as duas datas de inscrição (ou nenhuma).",
      });
    if (a && b && b < a)
      ctx.addIssue({ code: "custom", path: ["registrationEndsOn"], message: "O fim precisa ser depois do início." });
    if (v.registrationMode === "external" && !v.registrationUrl)
      ctx.addIssue({ code: "custom", path: ["registrationUrl"], message: "Informe o link de inscrição." });
    if (v.workloadHours && Number(v.workloadHours) > 1000)
      ctx.addIssue({ code: "custom", path: ["workloadHours"], message: "Máximo 1.000 horas." });
  });
export type CampaignInput = z.input<typeof campaignSchema>;

function campaignValues(d: z.infer<typeof campaignSchema>) {
  return {
    slug: d.slug,
    number: toIntOrNull(d.number),
    year: d.year,
    title: d.title,
    summary: d.summary,
    about: d.about,
    registrationStartsOn: toNull(d.registrationStartsOn),
    registrationEndsOn: toNull(d.registrationEndsOn),
    startsOn: d.startsOn,
    endsOn: d.endsOn,
    statusOverride: d.statusOverride === "" ? null : d.statusOverride,
    registrationMode: d.registrationMode,
    registrationUrl: toNull(d.registrationUrl),
    participationInfo: d.participationInfo,
    publicTeamsCount: toIntOrNull(d.publicTeamsCount),
    publicParticipantsCount: toIntOrNull(d.publicParticipantsCount),
    preliminaryDetectionsCount: toIntOrNull(d.preliminaryDetectionsCount),
    provisionalDetectionsCount: toIntOrNull(d.provisionalDetectionsCount),
    resultsSummary: d.resultsSummary,
    certificatesInfo: d.certificatesInfo,
    workloadHours: toIntOrNull(d.workloadHours),
    certificateTemplateId: toNull(d.certificateTemplateId),
    published: d.published,
  };
}

/** Cria (id null) ou altera uma campanha. Devolve o id. */
export async function saveCampaign(db: Db, actor: Actor, id: string | null, input: CampaignInput) {
  authorize(actor, "planetary.manage");
  const data = parseInput(campaignSchema, input);
  if (id !== null && !uuid.safeParse(id).success) throw new DomainError("not_found", "Campanha não encontrada.");
  const values = campaignValues(data);
  return db.transaction(async (tx) => {
    const [clash] = await tx
      .select({ id: asteroidCampaigns.id })
      .from(asteroidCampaigns)
      .where(eq(asteroidCampaigns.slug, values.slug));
    if (clash && clash.id !== id)
      throw new DomainError("conflict", "Já existe uma campanha com esse endereço. Escolha outro.");
    const [row] = id
      ? await tx
          .update(asteroidCampaigns)
          .set(values)
          .where(eq(asteroidCampaigns.id, id))
          .returning({ id: asteroidCampaigns.id })
      : await tx
          .insert(asteroidCampaigns)
          .values({ ...values, createdBy: actor.userId })
          .returning({ id: asteroidCampaigns.id });
    if (!row) throw new DomainError("not_found", "Campanha não encontrada.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: id ? "planetary.campaign.update" : "planetary.campaign.create",
      targetType: "asteroid_campaign",
      targetId: row.id,
      details: { slug: values.slug, published: values.published, statusOverride: values.statusOverride },
    });
    return row.id;
  });
}

/** Apaga campanha sem participantes nem certificados (senão, despublique). */
export async function deleteCampaign(db: Db, actor: Actor, id: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Campanha não encontrada.");
  await db.transaction(async (tx) => {
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(asteroidParticipants)
      .where(eq(asteroidParticipants.campaignId, id));
    if (n > 0)
      throw new DomainError("in_use", "A campanha tem participantes. Para tirá-la do ar, desmarque “Publicada”.");
    const gone = await tx
      .delete(asteroidCampaigns)
      .where(eq(asteroidCampaigns.id, id))
      .returning({ id: asteroidCampaigns.id });
    if (gone.length === 0) throw new DomainError("not_found", "Campanha não encontrada.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.campaign.delete",
      targetType: "asteroid_campaign",
      targetId: id,
    });
  });
}

/** Tudo de uma campanha para o painel (inclui nomes completos: só administração). */
export async function getCampaignAdmin(db: Db, actor: Actor, id: string, now = new Date()) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) return null;
  const [row] = await db.select().from(asteroidCampaigns).where(eq(asteroidCampaigns.id, id));
  if (!row) return null;
  const [card] = await withCounts(db, [row], now);
  const [milestones, teams, participants, detections, credits] = await Promise.all([
    db
      .select()
      .from(asteroidCampaignMilestones)
      .where(eq(asteroidCampaignMilestones.campaignId, id))
      .orderBy(asc(asteroidCampaignMilestones.startsOn)),
    db
      .select({ team: asteroidTeams, organizationName: organizations.name })
      .from(asteroidTeams)
      .leftJoin(organizations, eq(organizations.id, asteroidTeams.organizationId))
      .where(eq(asteroidTeams.campaignId, id))
      .orderBy(asc(asteroidTeams.name)),
    db
      .select({
        participant: asteroidParticipants,
        displayName: profiles.displayName,
        email: authUsers.email,
        teamName: asteroidTeams.name,
        certificateId: asteroidCertificates.id,
        certificateCode: asteroidCertificates.code,
        certificateRevoked: asteroidCertificates.revokedAt,
      })
      .from(asteroidParticipants)
      .leftJoin(profiles, eq(profiles.id, asteroidParticipants.userId))
      .leftJoin(authUsers, eq(authUsers.id, asteroidParticipants.userId))
      .leftJoin(asteroidTeams, eq(asteroidTeams.id, asteroidParticipants.teamId))
      .leftJoin(asteroidCertificates, eq(asteroidCertificates.participantId, asteroidParticipants.id))
      .where(eq(asteroidParticipants.campaignId, id))
      .orderBy(asc(asteroidParticipants.fullName)),
    db
      .select({ detection: asteroidDetections, teamName: asteroidTeams.name })
      .from(asteroidDetections)
      .leftJoin(asteroidTeams, eq(asteroidTeams.id, asteroidDetections.teamId))
      .where(eq(asteroidDetections.campaignId, id))
      .orderBy(asc(asteroidDetections.designation)),
    db
      .select({
        detectionId: asteroidDetectionCredits.detectionId,
        participantId: asteroidDetectionCredits.participantId,
      })
      .from(asteroidDetectionCredits)
      .innerJoin(asteroidDetections, eq(asteroidDetections.id, asteroidDetectionCredits.detectionId))
      .where(eq(asteroidDetections.campaignId, id)),
  ]);
  return { campaign: card!, milestones, teams, participants, detections, credits };
}

// ---------------------------------------------------------------------------
// Administração: cronograma
// ---------------------------------------------------------------------------

const milestoneSchema = z
  .object({
    campaignId: uuid,
    startsOn: day,
    endsOn: optionalDay,
    title: z.string().trim().min(2, "Informe a etapa.").max(200, "Use no máximo 200 caracteres."),
    description: z.string().trim().max(2000, "Use no máximo 2.000 caracteres.").default(""),
  })
  .refine((v) => !v.endsOn || v.endsOn >= v.startsOn, {
    path: ["endsOn"],
    message: "O fim precisa ser depois do início.",
  });

export async function addMilestone(db: Db, actor: Actor, input: z.input<typeof milestoneSchema>) {
  authorize(actor, "planetary.manage");
  const d = parseInput(milestoneSchema, input);
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(asteroidCampaignMilestones)
      .values({ ...d, endsOn: toNull(d.endsOn) })
      .returning({ id: asteroidCampaignMilestones.id });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.milestone.create",
      targetType: "asteroid_campaign",
      targetId: d.campaignId,
      details: { milestoneId: row!.id },
    });
  });
}

export async function removeMilestone(db: Db, actor: Actor, id: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Etapa não encontrada.");
  await db.transaction(async (tx) => {
    const [gone] = await tx
      .delete(asteroidCampaignMilestones)
      .where(eq(asteroidCampaignMilestones.id, id))
      .returning({ campaignId: asteroidCampaignMilestones.campaignId });
    if (!gone) throw new DomainError("not_found", "Etapa não encontrada.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.milestone.delete",
      targetType: "asteroid_campaign",
      targetId: gone.campaignId,
    });
  });
}

// ---------------------------------------------------------------------------
// Administração: equipes
// ---------------------------------------------------------------------------

const teamSchema = z.object({
  campaignId: uuid,
  name: z.string().trim().min(2, "Informe o nome da equipe.").max(120, "Use no máximo 120 caracteres."),
  institution: z.string().trim().max(200, "Use no máximo 200 caracteres.").default(""),
  city: z.string().trim().max(120, "Use no máximo 120 caracteres.").default(""),
  organizationSlug: z.string().trim().max(120).default(""),
});

export async function saveTeam(db: Db, actor: Actor, id: string | null, input: z.input<typeof teamSchema>) {
  authorize(actor, "planetary.manage");
  const d = parseInput(teamSchema, input);
  if (id !== null && !uuid.safeParse(id).success) throw new DomainError("not_found", "Equipe não encontrada.");
  let organizationId: string | null = null;
  if (d.organizationSlug) {
    const [org] = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.slug, d.organizationSlug));
    if (!org) throw new DomainError("not_found", "Organização não encontrada (confira o endereço /o/…).");
    organizationId = org.id;
  }
  const values = { name: d.name, institution: d.institution, city: d.city, organizationId };
  return db.transaction(async (tx) => {
    const [clash] = await tx
      .select({ id: asteroidTeams.id })
      .from(asteroidTeams)
      .where(and(eq(asteroidTeams.campaignId, d.campaignId), eq(asteroidTeams.name, d.name)));
    if (clash && clash.id !== id) throw new DomainError("conflict", "Já existe uma equipe com esse nome na campanha.");
    const [row] = id
      ? await tx
          .update(asteroidTeams)
          .set(values)
          .where(and(eq(asteroidTeams.id, id), eq(asteroidTeams.campaignId, d.campaignId)))
          .returning({ id: asteroidTeams.id })
      : await tx
          .insert(asteroidTeams)
          .values({ ...values, campaignId: d.campaignId })
          .returning({ id: asteroidTeams.id });
    if (!row) throw new DomainError("not_found", "Equipe não encontrada.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: id ? "planetary.team.update" : "planetary.team.create",
      targetType: "asteroid_team",
      targetId: row.id,
    });
    return row.id;
  });
}

export async function deleteTeam(db: Db, actor: Actor, id: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Equipe não encontrada.");
  await db.transaction(async (tx) => {
    const gone = await tx.delete(asteroidTeams).where(eq(asteroidTeams.id, id)).returning({ id: asteroidTeams.id });
    if (gone.length === 0) throw new DomainError("not_found", "Equipe não encontrada.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.team.delete",
      targetType: "asteroid_team",
      targetId: id,
    });
  });
}

// ---------------------------------------------------------------------------
// Administração: participantes
// ---------------------------------------------------------------------------

const addParticipantSchema = z.object({
  campaignId: uuid,
  fullName: z.string().trim().min(2, "Informe o nome completo.").max(120, "Use no máximo 120 caracteres."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .refine((v) => v === "" || z.email().safeParse(v).success, "E-mail inválido.")
    .default(""),
  teamId: z
    .string()
    .refine((v) => v === "" || uuid.safeParse(v).success, "Equipe inválida.")
    .default(""),
});

/**
 * A coordenação cadastra um participante. Com e-mail de conta existente, a
 * participação fica ligada à conta (painel, XP e certificado na conta); sem conta,
 * só o nome (para o certificado).
 */
export async function addParticipant(db: Db, actor: Actor, input: z.input<typeof addParticipantSchema>) {
  authorize(actor, "planetary.manage");
  const d = parseInput(addParticipantSchema, input);
  return db.transaction(async (tx) => {
    let userId: string | null = null;
    if (d.email) {
      const [u] = await tx
        .select({ id: authUsers.id })
        .from(authUsers)
        .where(sql`lower(${authUsers.email}) = ${d.email}`);
      if (!u)
        throw new DomainError("not_found", "Nenhuma conta com esse e-mail. Deixe vazio para cadastrar só o nome.");
      userId = u.id;
      const [dup] = await tx
        .select({ id: asteroidParticipants.id })
        .from(asteroidParticipants)
        .where(and(eq(asteroidParticipants.campaignId, d.campaignId), eq(asteroidParticipants.userId, u.id)));
      if (dup) throw new DomainError("conflict", "Essa conta já está nesta campanha.");
    }
    const [row] = await tx
      .insert(asteroidParticipants)
      .values({
        campaignId: d.campaignId,
        userId,
        teamId: toNull(d.teamId),
        fullName: d.fullName,
        status: "active",
        createdBy: actor.userId,
      })
      .returning({ id: asteroidParticipants.id });
    if (userId) await evaluateAchievements(tx, userId);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.participant.create",
      targetType: "asteroid_participant",
      targetId: row!.id,
      details: { campaignId: d.campaignId, linkedAccount: Boolean(userId) },
    });
    return row!.id;
  });
}

const updateParticipantSchema = z.object({
  id: uuid,
  fullName: z.string().trim().min(2, "Informe o nome completo.").max(120, "Use no máximo 120 caracteres."),
  teamId: z
    .string()
    .refine((v) => v === "" || uuid.safeParse(v).success, "Equipe inválida.")
    .default(""),
  status: z.enum(ASTEROID_PARTICIPANT_STATUSES, { error: "Escolha a situação." }),
  coordinationNotes: z.string().trim().max(2000, "Use no máximo 2.000 caracteres.").default(""),
});

export async function updateParticipant(db: Db, actor: Actor, input: z.input<typeof updateParticipantSchema>) {
  authorize(actor, "planetary.manage");
  const d = parseInput(updateParticipantSchema, input);
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select({ status: asteroidParticipants.status, userId: asteroidParticipants.userId })
      .from(asteroidParticipants)
      .where(eq(asteroidParticipants.id, d.id));
    if (!before) throw new DomainError("not_found", "Participante não encontrado.");
    const [p] = await tx
      .update(asteroidParticipants)
      .set({ fullName: d.fullName, teamId: toNull(d.teamId), status: d.status, coordinationNotes: d.coordinationNotes })
      .where(eq(asteroidParticipants.id, d.id))
      .returning();
    if (p!.userId && before.status !== d.status) {
      if (d.status === "active") {
        await notify(tx, [p!.userId], {
          kind: "planetary.application",
          title: "Sua inscrição na campanha foi aceita",
          body: "Confira sua equipe e os próximos passos no seu painel da Defesa Planetária.",
          link: "/defesa-planetaria/meu-programa",
        });
      } else if (d.status === "rejected") {
        await notify(tx, [p!.userId], {
          kind: "planetary.application",
          title: "Sua inscrição na campanha não foi aceita",
          body: "Fale com a coordenação pela Central de Suporte se tiver dúvidas.",
          link: "/defesa-planetaria/meu-programa",
        });
      }
      await evaluateAchievements(tx, p!.userId);
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.participant.update",
      targetType: "asteroid_participant",
      targetId: d.id,
      details: { status: d.status, statusBefore: before.status },
    });
  });
}

/**
 * Valida a participação ativa (condição do certificado) ou registra a conclusão
 * da campanha. Cada uma lança o XP da regra correspondente uma única vez.
 */
export async function markParticipant(
  db: Db,
  actor: Actor,
  input: { id: string; mark: "validated" | "completed" | "unvalidate" },
) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(input.id).success) throw new DomainError("not_found", "Participante não encontrado.");
  await db.transaction(async (tx) => {
    const [p] = await tx.select().from(asteroidParticipants).where(eq(asteroidParticipants.id, input.id));
    if (!p) throw new DomainError("not_found", "Participante não encontrado.");
    if (p.status !== "active") throw new DomainError("invalid", "Aceite a inscrição antes de validar a participação.");
    if (input.mark === "unvalidate") {
      const [cert] = await tx
        .select({ id: asteroidCertificates.id })
        .from(asteroidCertificates)
        .where(and(eq(asteroidCertificates.participantId, p.id), sql`${asteroidCertificates.revokedAt} is null`));
      if (cert) throw new DomainError("invalid", "Revogue o certificado antes de desfazer a validação.");
      await tx
        .update(asteroidParticipants)
        .set({ validatedAt: null, validatedBy: null, completedAt: null })
        .where(eq(asteroidParticipants.id, p.id));
    } else if (input.mark === "validated") {
      await tx
        .update(asteroidParticipants)
        .set({ validatedAt: p.validatedAt ?? new Date(), validatedBy: p.validatedBy ?? actor.userId })
        .where(eq(asteroidParticipants.id, p.id));
      if (p.userId)
        await awardRuleXp(tx, {
          userId: p.userId,
          ruleKey: "active_participation",
          source: `participation:${p.id}`,
          campaignId: p.campaignId,
          createdBy: actor.userId,
        });
    } else {
      if (!p.validatedAt) throw new DomainError("invalid", "Valide a participação ativa antes de concluir.");
      await tx
        .update(asteroidParticipants)
        .set({ completedAt: p.completedAt ?? new Date() })
        .where(eq(asteroidParticipants.id, p.id));
      if (p.userId)
        await awardRuleXp(tx, {
          userId: p.userId,
          ruleKey: "campaign_finished",
          source: `campaign_finished:${p.id}`,
          campaignId: p.campaignId,
          createdBy: actor.userId,
        });
    }
    if (p.userId) await evaluateAchievements(tx, p.userId);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: `planetary.participant.${input.mark}`,
      targetType: "asteroid_participant",
      targetId: p.id,
    });
  });
}

/** Valida em lote a participação de todos os ativos de uma equipe ou da campanha. */
export async function validateAllActive(db: Db, actor: Actor, campaignId: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(campaignId).success) throw new DomainError("not_found", "Campanha não encontrada.");
  const pending = await db
    .select({ id: asteroidParticipants.id })
    .from(asteroidParticipants)
    .where(
      and(
        eq(asteroidParticipants.campaignId, campaignId),
        eq(asteroidParticipants.status, "active"),
        sql`${asteroidParticipants.validatedAt} is null`,
      ),
    );
  for (const p of pending) await markParticipant(db, actor, { id: p.id, mark: "validated" });
  return pending.length;
}

// ---------------------------------------------------------------------------
// Administração: detecções (sempre preliminares; validação da coordenação)
// ---------------------------------------------------------------------------

const detectionSchema = z.object({
  campaignId: uuid,
  designation: z.string().trim().min(1, "Informe a designação.").max(60, "Use no máximo 60 caracteres."),
  observedOn: optionalDay,
  status: z.enum(ASTEROID_DETECTION_STATUSES, { error: "Escolha a situação." }),
  teamId: z
    .string()
    .refine((v) => v === "" || uuid.safeParse(v).success, "Equipe inválida.")
    .default(""),
  notes: z.string().trim().max(2000, "Use no máximo 2.000 caracteres.").default(""),
  participantIds: z.array(uuid).max(50, "No máximo 50 participantes.").default([]),
});
export type DetectionInput = z.input<typeof detectionSchema>;

export async function saveDetection(db: Db, actor: Actor, id: string | null, input: DetectionInput) {
  authorize(actor, "planetary.manage");
  const d = parseInput(detectionSchema, input);
  if (id !== null && !uuid.safeParse(id).success) throw new DomainError("not_found", "Detecção não encontrada.");
  return db.transaction(async (tx) => {
    const values = {
      designation: d.designation,
      observedOn: toNull(d.observedOn),
      status: d.status,
      teamId: toNull(d.teamId),
      notes: d.notes,
    };
    const [row] = id
      ? await tx
          .update(asteroidDetections)
          .set(values)
          .where(and(eq(asteroidDetections.id, id), eq(asteroidDetections.campaignId, d.campaignId)))
          .returning()
      : await tx
          .insert(asteroidDetections)
          .values({ ...values, campaignId: d.campaignId, createdBy: actor.userId })
          .returning();
    if (!row) throw new DomainError("not_found", "Detecção não encontrada.");
    // Créditos: só participantes desta campanha.
    const valid = d.participantIds.length
      ? await tx
          .select({ id: asteroidParticipants.id })
          .from(asteroidParticipants)
          .where(
            and(inArray(asteroidParticipants.id, d.participantIds), eq(asteroidParticipants.campaignId, d.campaignId)),
          )
      : [];
    await tx.delete(asteroidDetectionCredits).where(eq(asteroidDetectionCredits.detectionId, row.id));
    if (valid.length)
      await tx
        .insert(asteroidDetectionCredits)
        .values(valid.map((v) => ({ detectionId: row.id, participantId: v.id })));
    // Já validada: novos creditados também recebem o XP (uma vez por detecção).
    if (row.validatedAt) await awardDetectionXp(tx, row.id, actor.userId);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: id ? "planetary.detection.update" : "planetary.detection.create",
      targetType: "asteroid_detection",
      targetId: row.id,
      details: { status: d.status, credits: valid.length },
    });
    return row.id;
  });
}

/** Validação da coordenação: só então os creditados recebem o XP de contribuição. */
export async function validateDetection(db: Db, actor: Actor, id: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Detecção não encontrada.");
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(asteroidDetections)
      .set({ validatedAt: new Date(), validatedBy: actor.userId })
      .where(and(eq(asteroidDetections.id, id), sql`${asteroidDetections.validatedAt} is null`))
      .returning({ id: asteroidDetections.id, status: asteroidDetections.status });
    if (!row) throw new DomainError("not_found", "Detecção não encontrada ou já validada.");
    if (row.status === "not_confirmed")
      throw new DomainError("invalid", "Detecção marcada como não confirmada não pode ser validada.");
    await awardDetectionXp(tx, row.id, actor.userId);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.detection.validate",
      targetType: "asteroid_detection",
      targetId: id,
    });
  });
}

export async function deleteDetection(db: Db, actor: Actor, id: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Detecção não encontrada.");
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ validatedAt: asteroidDetections.validatedAt })
      .from(asteroidDetections)
      .where(eq(asteroidDetections.id, id));
    if (!row) throw new DomainError("not_found", "Detecção não encontrada.");
    if (row.validatedAt)
      throw new DomainError("invalid", "Detecção validada não pode ser apagada; marque-a como não confirmada.");
    await tx.delete(asteroidDetections).where(eq(asteroidDetections.id, id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.detection.delete",
      targetType: "asteroid_detection",
      targetId: id,
    });
  });
}

/** Painel: o que espera a coordenação. */
export async function adminOverview(db: Db, actor: Actor) {
  authorize(actor, "planetary.manage");
  const [[applied], [activities], [unvalidated]] = await Promise.all([
    db.select({ n: count() }).from(asteroidParticipants).where(eq(asteroidParticipants.status, "applied")),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(sql`public.asteroid_activities`)
      .where(sql`status = 'pending'`),
    db
      .select({ n: count() })
      .from(asteroidDetections)
      .where(and(sql`${asteroidDetections.validatedAt} is null`, ne(asteroidDetections.status, "not_confirmed"))),
  ]);
  return {
    pendingApplications: applied?.n ?? 0,
    pendingActivities: activities?.n ?? 0,
    unvalidatedDetections: unvalidated?.n ?? 0,
  };
}
