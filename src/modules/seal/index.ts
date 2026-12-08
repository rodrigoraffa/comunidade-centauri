import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { FileStorage } from "@/adapters/storage/types";
import type { Db } from "@/lib/db";
import {
  memberships,
  organizations,
  platformRoles,
  profiles,
  sealApplications,
  sealAttachments,
  sealAwards,
  sealCriteria,
  sealCriteriaVersions,
  sealEvaluators,
  sealEvidence,
  sealHistory,
  sealReviews,
  type SealLevel,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { loadActor } from "@/modules/accounts";
import { recordAudit } from "@/modules/audit";
import { generateValidationCode, normalizeCode } from "@/modules/courses";
import { checkFile, safeFileName, typeFromName } from "@/modules/library";
import { notify, platformTeamIds } from "@/modules/notifications";
import { loadOrganizationRef } from "@/modules/organizations";
import { authorize, can, decide, type Actor, type OrganizationRef, type Resource } from "@/modules/permissions";

/**
 * Selo Centauri (Documento Mestre 5.6 e 7.5).
 *
 * Os critérios, pesos, níveis e prazos NÃO estão no código: ficam em versões
 * cadastradas no painel, que só valem depois de aprovadas pelo
 * superadministrador. Sem versão em vigor, ninguém pede avaliação.
 */

export type ApplicationStatus = (typeof sealApplications.$inferSelect)["status"];
export type AwardStatus = (typeof sealAwards.$inferSelect)["status"];
export type VersionStatus = (typeof sealCriteriaVersions.$inferSelect)["status"];
export type Score = 0 | 1 | 2;

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  draft: "Em preenchimento",
  submitted: "Enviado, em conferência",
  returned: "Devolvido para complementar",
  in_review: "Em avaliação",
  decided: "Resultado publicado",
  appealed: "Em recurso",
  closed: "Encerrado",
  withdrawn: "Retirado pela escola",
};

export const AWARD_STATUS_LABELS: Record<AwardStatus, string> = {
  active: "Vigente",
  suspended: "Suspenso",
  cancelled: "Cancelado",
  expired: "Vencido",
};

export const VERSION_STATUS_LABELS: Record<VersionStatus, string> = {
  draft: "Rascunho",
  pending_approval: "Aguardando aprovação",
  active: "Em vigor",
  retired: "Substituída",
};

export const SCORE_LABELS: Record<Score, string> = {
  0: "Não atende",
  1: "Atende parcialmente",
  2: "Atende plenamente",
};

const MAX_ATTACHMENTS = 20;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ATTACHMENT_TYPES = { pdf: "pdf", png: "png", jpeg: "jpg", webp: "webp" } as const;
export const SEAL_ATTACHMENT_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp";
/** Quem participou da escola nos últimos 2 anos também não a avalia. */
const PAST_MEMBERSHIP_YEARS = 2;
const DAY = 86_400_000;

// ---------------------------------------------------------------------------
// Cálculo (funções puras)
// ---------------------------------------------------------------------------

export interface CriterionRef {
  id: string;
  points: number;
  mandatory: boolean;
}

/** Pontos de uma avaliação: não atende 0, parcial metade, pleno todos. */
export function reviewTotal(criteria: readonly CriterionRef[], scores: Record<string, Score>): number {
  return criteria.reduce((sum, c) => sum + (c.points * (scores[c.id] ?? 0)) / 2, 0);
}

/** Nível alcançado (o mais alto cuja pontuação mínima foi atingida) ou null. */
export function levelFor(levels: readonly SealLevel[], score: number): string | null {
  const reached = [...levels].sort((a, b) => b.minScore - a.minScore).find((l) => score >= l.minScore);
  return reached?.name ?? null;
}

/**
 * Consolida as avaliações. Com terceiro avaliador, valem as duas notas mais
 * próximas. Critério obrigatório com média zero impede o Selo.
 */
export function consolidate(
  criteria: readonly CriterionRef[],
  levels: readonly SealLevel[],
  reviews: readonly { scores: Record<string, Score>; total: number }[],
): { score: number; level: string | null; failedMandatory: boolean; used: number } {
  if (reviews.length === 0) throw new Error("sem avaliações");
  let used = [...reviews];
  if (used.length >= 3) {
    const pairs: [number, number][] = [];
    for (let i = 0; i < used.length; i++) for (let j = i + 1; j < used.length; j++) pairs.push([i, j]);
    pairs.sort(
      (a, b) =>
        Math.abs(used[a[0]]!.total - used[a[1]]!.total) - Math.abs(used[b[0]]!.total - used[b[1]]!.total) ||
        a[0] - b[0] ||
        a[1] - b[1],
    );
    const [i, j] = pairs[0]!;
    used = [used[i]!, used[j]!];
  }
  const score = Math.round((used.reduce((s, r) => s + r.total, 0) / used.length) * 100) / 100;
  const failedMandatory = criteria
    .filter((c) => c.mandatory)
    .some((c) => used.reduce((s, r) => s + (r.scores[c.id] ?? 0), 0) === 0);
  return { score, level: failedMandatory ? null : levelFor(levels, score), failedMandatory, used: used.length };
}

/** Diferença entre as duas primeiras avaliações (para pedir desempate). */
export function needsTiebreak(totals: readonly number[], threshold: number): boolean {
  return totals.length >= 2 && Math.abs(totals[0]! - totals[1]!) > threshold;
}

// ---------------------------------------------------------------------------
// Versões de critérios (cadastro e aprovação)
// ---------------------------------------------------------------------------

const levelsField = z
  .string()
  .trim()
  .min(1, "Informe pelo menos um nível.")
  .transform((v, ctx) => {
    const levels: SealLevel[] = [];
    for (const line of v
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)) {
      const m = /^(.{1,60}?)\s*[=:]\s*(\d{1,3})$/.exec(line);
      if (!m) {
        ctx.addIssue({ code: "custom", message: `Linha inválida: “${line}”. Use Nome = pontuação mínima.` });
        return z.NEVER;
      }
      levels.push({ name: m[1]!.trim(), minScore: Number(m[2]) });
    }
    if (levels.length > 10) {
      ctx.addIssue({ code: "custom", message: "No máximo 10 níveis." });
      return z.NEVER;
    }
    if (new Set(levels.map((l) => l.minScore)).size !== levels.length) {
      ctx.addIssue({ code: "custom", message: "Cada nível precisa de uma pontuação mínima diferente." });
      return z.NEVER;
    }
    return levels.sort((a, b) => a.minScore - b.minScore);
  });

const versionSchema = z.object({
  title: z.string().trim().min(3, "Dê um nome à versão.").max(120),
  levels: levelsField,
  validityMonths: z.coerce.number().int().min(1, "Entre 1 e 120 meses.").max(120, "Entre 1 e 120 meses."),
  divergenceThreshold: z.coerce.number().int().min(0).max(100, "Entre 0 e 100 pontos."),
  appealDays: z.coerce.number().int().min(1, "Entre 1 e 180 dias.").max(180, "Entre 1 e 180 dias."),
  retryMonths: z.coerce.number().int().min(0).max(60, "Entre 0 e 60 meses."),
});
export type VersionInput = z.input<typeof versionSchema>;

const criterionSchema = z.object({
  versionId: z.uuid(),
  position: z.coerce.number().int().min(1, "Posição de 1 a 50.").max(50, "Posição de 1 a 50."),
  title: z.string().trim().min(3, "Dê um nome ao critério.").max(140),
  description: z.string().trim().max(2000).default(""),
  evidenceHint: z.string().trim().max(1000).default(""),
  points: z.coerce.number().int().min(1, "De 1 a 100 pontos.").max(100, "De 1 a 100 pontos."),
  mandatory: z.boolean().default(false),
});
export type CriterionInput = z.input<typeof criterionSchema>;

async function loadVersion(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) throw new DomainError("not_found", "Versão não encontrada.");
  const [v] = await db.select().from(sealCriteriaVersions).where(eq(sealCriteriaVersions.id, id)).limit(1);
  if (!v) throw new DomainError("not_found", "Versão não encontrada.");
  return v;
}

async function versionCriteria(db: Db, versionId: string) {
  return db
    .select()
    .from(sealCriteria)
    .where(eq(sealCriteria.versionId, versionId))
    .orderBy(asc(sealCriteria.position));
}

export async function listSealVersions(db: Db, actor: Actor) {
  authorize(actor, "seal.criteria.manage");
  const versions = await db.select().from(sealCriteriaVersions).orderBy(desc(sealCriteriaVersions.createdAt));
  const crit = versions.length
    ? await db
        .select()
        .from(sealCriteria)
        .where(
          inArray(
            sealCriteria.versionId,
            versions.map((v) => v.id),
          ),
        )
        .orderBy(asc(sealCriteria.position))
    : [];
  return versions.map((v) => ({ ...v, criteria: crit.filter((c) => c.versionId === v.id) }));
}

/** Versão em vigor com seus critérios, ou null (critérios ainda não aprovados). Público. */
export async function activeSealVersion(db: Db) {
  const [v] = await db.select().from(sealCriteriaVersions).where(eq(sealCriteriaVersions.status, "active")).limit(1);
  if (!v) return null;
  return { ...v, criteria: await versionCriteria(db, v.id) };
}

export async function createSealVersion(db: Db, actor: Actor, input: VersionInput) {
  authorize(actor, "seal.criteria.manage");
  const d = parseInput(versionSchema, input);
  return db.transaction(async (tx) => {
    const [v] = await tx
      .insert(sealCriteriaVersions)
      .values({ ...d, createdBy: actor.userId })
      .returning({ id: sealCriteriaVersions.id });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "seal.version.create",
      targetType: "seal_criteria_version",
      targetId: v!.id,
      details: { title: d.title },
    });
    return v!;
  });
}

async function requireDraft(db: Db, versionId: string) {
  const v = await loadVersion(db, versionId);
  if (v.status !== "draft") throw new DomainError("state", "Só versões em rascunho podem mudar.");
  return v;
}

export async function updateSealVersion(db: Db, actor: Actor, id: string, input: VersionInput) {
  authorize(actor, "seal.criteria.manage");
  await requireDraft(db, id);
  const d = parseInput(versionSchema, input);
  await db.transaction(async (tx) => {
    await tx.update(sealCriteriaVersions).set(d).where(eq(sealCriteriaVersions.id, id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "seal.version.update",
      targetType: "seal_criteria_version",
      targetId: id,
    });
  });
}

export async function saveCriterion(db: Db, actor: Actor, input: CriterionInput & { id?: string }) {
  authorize(actor, "seal.criteria.manage");
  const d = parseInput(criterionSchema, input);
  await requireDraft(db, d.versionId);
  const clash = await db
    .select({ id: sealCriteria.id })
    .from(sealCriteria)
    .where(and(eq(sealCriteria.versionId, d.versionId), eq(sealCriteria.position, d.position)))
    .limit(1);
  if (clash[0] && clash[0].id !== input.id) throw new DomainError("position", "Já existe critério nesta posição.");
  await db.transaction(async (tx) => {
    if (input.id) {
      if (!z.uuid().safeParse(input.id).success) throw new DomainError("not_found", "Critério não encontrado.");
      await tx
        .update(sealCriteria)
        .set({ ...d })
        .where(and(eq(sealCriteria.id, input.id), eq(sealCriteria.versionId, d.versionId)));
    } else {
      await tx.insert(sealCriteria).values(d);
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      action: input.id ? "seal.criterion.update" : "seal.criterion.create",
      targetType: "seal_criteria_version",
      targetId: d.versionId,
      details: { title: d.title, points: d.points, mandatory: d.mandatory },
    });
  });
}

export async function removeCriterion(db: Db, actor: Actor, criterionId: string) {
  authorize(actor, "seal.criteria.manage");
  if (!z.uuid().safeParse(criterionId).success) throw new DomainError("not_found", "Critério não encontrado.");
  const [c] = await db.select().from(sealCriteria).where(eq(sealCriteria.id, criterionId)).limit(1);
  if (!c) throw new DomainError("not_found", "Critério não encontrado.");
  await requireDraft(db, c.versionId);
  await db.delete(sealCriteria).where(eq(sealCriteria.id, c.id));
}

export async function deleteDraftVersion(db: Db, actor: Actor, id: string) {
  authorize(actor, "seal.criteria.manage");
  const v = await requireDraft(db, id);
  await db.transaction(async (tx) => {
    await tx.delete(sealCriteriaVersions).where(eq(sealCriteriaVersions.id, v.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "seal.version.delete",
      targetType: "seal_criteria_version",
      targetId: v.id,
      details: { title: v.title },
    });
  });
}

/** Envia para aprovação. Confere a coerência: critérios, níveis e pontuação máxima. */
export async function submitSealVersion(db: Db, actor: Actor, id: string) {
  authorize(actor, "seal.criteria.manage");
  const v = await requireDraft(db, id);
  const crit = await versionCriteria(db, id);
  if (crit.length === 0) throw new DomainError("empty", "Cadastre pelo menos um critério.");
  if (v.levels.length === 0) throw new DomainError("levels", "Cadastre pelo menos um nível.");
  const max = crit.reduce((s, c) => s + c.points, 0);
  const unreachable = v.levels.filter((l) => l.minScore > max);
  if (unreachable.length)
    throw new DomainError(
      "levels",
      `Os critérios somam ${max} pontos; o nível ${unreachable[0]!.name} pede ${unreachable[0]!.minScore}.`,
    );
  await db.transaction(async (tx) => {
    await tx
      .update(sealCriteriaVersions)
      .set({ status: "pending_approval", submittedBy: actor.userId })
      .where(eq(sealCriteriaVersions.id, id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "seal.version.submit",
      targetType: "seal_criteria_version",
      targetId: id,
      details: { criteria: crit.length, maxScore: max, levels: v.levels },
    });
    await notify(
      tx,
      await platformTeamIds(tx, ["super_admin"]),
      {
        kind: "seal.version.approval",
        title: `Critérios do Selo para aprovar: ${v.title}`,
        link: "/admin/selo/criterios",
      },
      actor.userId,
    );
  });
}

/** Superadministrador aprova (passa a valer e substitui a anterior) ou devolve. */
export async function reviewSealVersion(db: Db, actor: Actor, id: string, approve: boolean) {
  authorize(actor, "seal.criteria.approve");
  const v = await loadVersion(db, id);
  if (v.status !== "pending_approval") throw new DomainError("state", "Esta versão não está aguardando aprovação.");
  const now = new Date();
  await db.transaction(async (tx) => {
    if (approve) {
      await tx.update(sealCriteriaVersions).set({ status: "retired" }).where(eq(sealCriteriaVersions.status, "active"));
      await tx
        .update(sealCriteriaVersions)
        .set({ status: "active", approvedBy: actor.userId, approvedAt: now })
        .where(eq(sealCriteriaVersions.id, id));
    } else {
      await tx.update(sealCriteriaVersions).set({ status: "draft" }).where(eq(sealCriteriaVersions.id, id));
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      action: approve ? "seal.version.approve" : "seal.version.return",
      targetType: "seal_criteria_version",
      targetId: id,
    });
  });
}

// ---------------------------------------------------------------------------
// Avaliadores
// ---------------------------------------------------------------------------

export async function listEvaluators(db: Db, actor: Actor) {
  authorize(actor, "seal.manage");
  return db
    .select({ userId: sealEvaluators.userId, name: profiles.displayName, createdAt: sealEvaluators.createdAt })
    .from(sealEvaluators)
    .innerJoin(profiles, eq(profiles.id, sealEvaluators.userId))
    .orderBy(asc(profiles.displayName));
}

/** Quem pode ser designado: administradores Centauri (a matriz põe o avaliador nessa coluna). */
export async function evaluatorCandidates(db: Db, actor: Actor) {
  authorize(actor, "seal.evaluators.manage");
  return db
    .selectDistinct({ userId: platformRoles.userId, name: profiles.displayName })
    .from(platformRoles)
    .innerJoin(profiles, eq(profiles.id, platformRoles.userId))
    .where(inArray(platformRoles.role, ["centauri_admin", "super_admin"]))
    .orderBy(asc(profiles.displayName));
}

export async function setEvaluator(db: Db, actor: Actor, userId: string, designate: boolean) {
  authorize(actor, "seal.evaluators.manage");
  if (!z.uuid().safeParse(userId).success) throw new DomainError("not_found", "Pessoa não encontrada.");
  await db.transaction(async (tx) => {
    if (designate) {
      const [role] = await tx
        .select({ role: platformRoles.role })
        .from(platformRoles)
        .where(and(eq(platformRoles.userId, userId), inArray(platformRoles.role, ["centauri_admin", "super_admin"])))
        .limit(1);
      if (!role) throw new DomainError("role", "O avaliador precisa ser da administração Centauri.");
      await tx.insert(sealEvaluators).values({ userId, designatedBy: actor.userId }).onConflictDoNothing();
    } else {
      await tx.delete(sealEvaluators).where(eq(sealEvaluators.userId, userId));
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      action: designate ? "seal.evaluator.add" : "seal.evaluator.remove",
      targetType: "user",
      targetId: userId,
    });
  });
}

// ---------------------------------------------------------------------------
// Pedidos (escola)
// ---------------------------------------------------------------------------

async function history(db: Db, applicationId: string, actorId: string | null, kind: string, note?: string | null) {
  await db.insert(sealHistory).values({ applicationId, actorId, kind, note: note ?? null });
}

const schoolResource = (school: OrganizationRef): Resource => ({ kind: "seal_application", school });

async function schoolRef(db: Db, schoolId: string) {
  if (!z.uuid().safeParse(schoolId).success) throw new DomainError("not_found", "Escola não encontrada.");
  const ref = await loadOrganizationRef(db, schoolId);
  if (!ref || ref.type !== "school") throw new DomainError("not_found", "Escola não encontrada.");
  return ref;
}

async function loadApplication(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) throw new DomainError("not_found", "Pedido não encontrado.");
  const [a] = await db.select().from(sealApplications).where(eq(sealApplications.id, id)).limit(1);
  if (!a) throw new DomainError("not_found", "Pedido não encontrado.");
  return a;
}

/** É o administrador institucional da escola (o "P" da matriz), sem olhar a filiação. */
const isSchoolAdmin = (actor: Actor, school: OrganizationRef) =>
  can(actor, "seal.request", schoolResource({ ...school, hasActiveAffiliation: true }));

async function schoolAdminIds(db: Db, schoolId: string) {
  const rows = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.organizationId, schoolId),
        eq(memberships.status, "active"),
        eq(memberships.role, "institutional_admin"),
      ),
    );
  return rows.map((r) => r.userId);
}

/** Escolas que a pessoa administra, com a situação do Selo de cada uma. */
export async function mySealSchools(db: Db, actor: Actor) {
  if (!actor.userId) return [];
  const ids = actor.memberships
    .filter((m) => m.status === "active" && m.role === "institutional_admin")
    .map((m) => m.organizationId);
  if (ids.length === 0) return [];
  const schools = await db
    .select({ id: organizations.id, name: organizations.name, slug: organizations.slug })
    .from(organizations)
    .where(and(inArray(organizations.id, ids), eq(organizations.type, "school"), eq(organizations.status, "active")))
    .orderBy(asc(organizations.name));
  const result = [];
  for (const s of schools) {
    const ref = await schoolRef(db, s.id);
    const apps = await db
      .select()
      .from(sealApplications)
      .where(eq(sealApplications.schoolId, s.id))
      .orderBy(desc(sealApplications.createdAt))
      .limit(10);
    const [award] = await db
      .select()
      .from(sealAwards)
      .where(and(eq(sealAwards.schoolId, s.id), eq(sealAwards.status, "active")))
      .orderBy(desc(sealAwards.awardedAt))
      .limit(1);
    result.push({
      ...s,
      hasActiveAffiliation: Boolean(ref.hasActiveAffiliation),
      canRequest: can(actor, "seal.request", schoolResource(ref)),
      applications: apps,
      award: award ?? null,
    });
  }
  return result;
}

export async function startApplication(db: Db, actor: Actor, schoolId: string, now = new Date()) {
  const school = await schoolRef(db, schoolId);
  authorize(actor, "seal.request", schoolResource(school));
  const version = await activeSealVersion(db);
  if (!version) throw new DomainError("no_criteria", "Os critérios do Selo ainda estão em definição.");
  // Quem não recebeu o Selo espera o prazo da versão para pedir de novo.
  const [last] = await db
    .select()
    .from(sealApplications)
    .where(and(eq(sealApplications.schoolId, school.id), inArray(sealApplications.status, ["decided", "closed"])))
    .orderBy(desc(sealApplications.decidedAt))
    .limit(1);
  if (last && !last.level && last.decidedAt && version.retryMonths > 0) {
    const until = new Date(last.decidedAt);
    until.setUTCMonth(until.getUTCMonth() + version.retryMonths);
    if (until > now)
      throw new DomainError(
        "retry",
        `Um novo pedido pode ser feito a partir de ${until.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`,
      );
  }
  try {
    return await db.transaction(async (tx) => {
      const [a] = await tx
        .insert(sealApplications)
        .values({ schoolId: school.id, versionId: version.id, requestedBy: actor.userId })
        .returning({ id: sealApplications.id });
      await history(tx, a!.id, actor.userId, "created");
      await recordAudit(tx, {
        actorId: actor.userId,
        action: "seal.application.create",
        targetType: "seal_application",
        targetId: a!.id,
        organizationId: school.id,
      });
      return a!;
    });
  } catch (e) {
    if (String((e as { cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code) === "23505")
      throw new DomainError("open", "A escola já tem um pedido em andamento.");
    throw e;
  }
}

type Viewer = "admin" | "school" | "evaluator";

/**
 * Pedido com o que cada perfil pode ver. A escola não vê quem avaliou nem as
 * notas individuais; o avaliador só vê as evidências depois de declarar que
 * não tem conflito de interesse, e só a própria avaliação.
 */
export async function getApplication(db: Db, actor: Actor, id: string) {
  const app = await loadApplication(db, id);
  const school = await schoolRef(db, app.schoolId);
  let viewer: Viewer;
  const [myReview] = actor.userId
    ? await db
        .select()
        .from(sealReviews)
        .where(and(eq(sealReviews.applicationId, app.id), eq(sealReviews.evaluatorId, actor.userId)))
        .limit(1)
    : [];
  // Avaliação às cegas: quem tem avaliação pendente neste pedido o vê como avaliador
  // (sem as notas dos outros), mesmo sendo da equipe Centauri.
  if (myReview && !myReview.submittedAt && can(actor, "seal.evaluate", schoolResource(school))) viewer = "evaluator";
  else if (can(actor, "seal.manage")) viewer = "admin";
  else if (decide(actor, "seal.application.view", schoolResource(school)).allowed) viewer = "school";
  else if (myReview && can(actor, "seal.evaluate", schoolResource(school))) viewer = "evaluator";
  else throw new DomainError("not_found", "Pedido não encontrado.");

  const [schoolRow] = await db
    .select({ name: organizations.name, slug: organizations.slug })
    .from(organizations)
    .where(eq(organizations.id, app.schoolId))
    .limit(1);
  const [version] = await db
    .select()
    .from(sealCriteriaVersions)
    .where(eq(sealCriteriaVersions.id, app.versionId))
    .limit(1);
  const criteria = await versionCriteria(db, app.versionId);
  const canSeeEvidence = viewer !== "evaluator" || Boolean(myReview?.conflictDeclaredAt);
  const [evidence, attachments, reviews, hist, award] = await Promise.all([
    canSeeEvidence ? db.select().from(sealEvidence).where(eq(sealEvidence.applicationId, app.id)) : Promise.resolve([]),
    canSeeEvidence
      ? db
          .select()
          .from(sealAttachments)
          .where(eq(sealAttachments.applicationId, app.id))
          .orderBy(asc(sealAttachments.createdAt))
      : Promise.resolve([]),
    viewer === "admin"
      ? db
          .select({ review: sealReviews, name: profiles.displayName })
          .from(sealReviews)
          .innerJoin(profiles, eq(profiles.id, sealReviews.evaluatorId))
          .where(eq(sealReviews.applicationId, app.id))
          .orderBy(asc(sealReviews.assignedAt))
      : Promise.resolve([]),
    viewer === "evaluator"
      ? Promise.resolve([])
      : db
          .select({ entry: sealHistory, name: profiles.displayName })
          .from(sealHistory)
          .leftJoin(profiles, eq(profiles.id, sealHistory.actorId))
          .where(eq(sealHistory.applicationId, app.id))
          .orderBy(asc(sealHistory.id)),
    db.select().from(sealAwards).where(eq(sealAwards.applicationId, app.id)).limit(1),
  ]);

  const editable = viewer === "school" && (app.status === "draft" || app.status === "returned");
  const appealUntil =
    app.status === "decided" && app.decidedAt && version
      ? new Date(app.decidedAt.getTime() + version.appealDays * DAY)
      : null;
  return {
    application: app,
    school: { ...school, name: schoolRow?.name ?? "—", slug: schoolRow?.slug ?? "" },
    version: version!,
    criteria,
    evidence,
    attachments,
    reviews,
    myReview: viewer === "evaluator" ? (myReview ?? null) : null,
    history:
      viewer === "admin"
        ? hist
        : // A escola vê o andamento, sem nomes da equipe nem dos avaliadores.
          hist.map((h) => ({ ...h, name: h.entry.actorId === actor.userId ? h.name : null })),
    award: award[0] ?? null,
    viewer,
    can: {
      edit: editable && can(actor, "seal.request", schoolResource(school)),
      withdraw: viewer === "school" && ["draft", "submitted", "returned"].includes(app.status),
      appeal: viewer === "school" && appealUntil !== null && appealUntil > new Date() && isSchoolAdmin(actor, school),
      attach: editable && attachments.length < MAX_ATTACHMENTS,
    },
    appealUntil,
  };
}

const evidenceSchema = z.object({
  applicationId: z.uuid(),
  criterionId: z.uuid(),
  description: z.string().trim().max(4000, "Use no máximo 4.000 caracteres."),
});

export async function saveEvidence(db: Db, actor: Actor, input: z.input<typeof evidenceSchema>) {
  const d = parseInput(evidenceSchema, input);
  const page = await getApplication(db, actor, d.applicationId);
  if (!page.can.edit) throw new DomainError("state", "O pedido não pode ser alterado agora.");
  if (!page.criteria.some((c) => c.id === d.criterionId))
    throw new DomainError("not_found", "Critério não encontrado.");
  await db
    .insert(sealEvidence)
    .values({ applicationId: d.applicationId, criterionId: d.criterionId, description: d.description })
    .onConflictDoUpdate({
      target: [sealEvidence.applicationId, sealEvidence.criterionId],
      set: { description: d.description, updatedAt: new Date() },
    });
}

export async function submitApplication(db: Db, actor: Actor, id: string) {
  const page = await getApplication(db, actor, id);
  if (!page.can.edit) throw new DomainError("state", "O pedido não pode ser enviado agora.");
  const filled = new Set(page.evidence.filter((e) => e.description.trim()).map((e) => e.criterionId));
  const missing = page.criteria.filter((c) => c.mandatory && !filled.has(c.id));
  if (missing.length)
    throw new DomainError(
      "missing",
      `Descreva as evidências dos critérios obrigatórios: ${missing.map((c) => c.title).join("; ")}.`,
    );
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.update(sealApplications).set({ status: "submitted", submittedAt: now }).where(eq(sealApplications.id, id));
    await history(tx, id, actor.userId, page.application.status === "returned" ? "resubmitted" : "submitted");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "seal.application.submit",
      targetType: "seal_application",
      targetId: id,
      organizationId: page.school.id,
    });
    await notify(
      tx,
      await platformTeamIds(tx, ["centauri_admin", "super_admin"]),
      { kind: "seal.submitted", title: `Pedido do Selo enviado: ${page.school.name}`, link: `/selo/pedido/${id}` },
      actor.userId,
    );
  });
}

export async function withdrawApplication(db: Db, actor: Actor, id: string) {
  const page = await getApplication(db, actor, id);
  if (!page.can.withdraw) throw new DomainError("state", "O pedido não pode ser retirado agora.");
  await db.transaction(async (tx) => {
    await tx.update(sealApplications).set({ status: "withdrawn" }).where(eq(sealApplications.id, id));
    await history(tx, id, actor.userId, "withdrawn");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "seal.application.withdraw",
      targetType: "seal_application",
      targetId: id,
      organizationId: page.school.id,
    });
  });
}

// Anexos de evidência ----------------------------------------------------------

function attachmentType(name: string) {
  const t = typeFromName(name);
  return t && t in ATTACHMENT_TYPES ? ATTACHMENT_TYPES[t as keyof typeof ATTACHMENT_TYPES] : null;
}
const PATH_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,90}$/;

const prepareSchema = z.object({
  applicationId: z.uuid(),
  fileName: z.string().trim().min(1).max(200),
  size: z.number().int().positive(),
});

export async function prepareSealAttachment(
  db: Db,
  storage: FileStorage,
  actor: Actor,
  input: z.input<typeof prepareSchema>,
) {
  const d = parseInput(prepareSchema, input);
  const page = await getApplication(db, actor, d.applicationId);
  if (!page.can.attach)
    throw new DomainError("state", `Não é possível anexar agora (até ${MAX_ATTACHMENTS} arquivos).`);
  if (!attachmentType(d.fileName)) throw new DomainError("type", "Anexe PDF ou imagem (PNG, JPG, WebP).");
  if (d.size > MAX_ATTACHMENT_BYTES) throw new DomainError("size", "O arquivo passa de 10 MB.");
  const path = `${d.applicationId}/${randomUUID()}-${safeFileName(d.fileName)}`;
  const { signedUrl, token } = await storage.createUploadUrl(path);
  return { path, signedUrl, token };
}

const confirmSchema = z.object({
  applicationId: z.uuid(),
  path: z.string().max(400),
  originalName: z.string().trim().min(1).max(200),
});

export async function confirmSealAttachment(
  db: Db,
  storage: FileStorage,
  actor: Actor,
  input: z.input<typeof confirmSchema>,
) {
  const d = parseInput(confirmSchema, input);
  const page = await getApplication(db, actor, d.applicationId);
  if (!page.can.attach) throw new DomainError("state", "Não é possível anexar agora.");
  if (!PATH_PATTERN.test(d.path) || !d.path.startsWith(`${d.applicationId}/`))
    throw new DomainError("path", "Envio inválido.");
  const bytes = await storage.read(d.path);
  if (!bytes) throw new DomainError("missing", "O arquivo não chegou. Tente enviar de novo.");
  const type = attachmentType(d.path);
  const check = checkFile(d.path, bytes);
  if (!type || !check.ok || bytes.length > MAX_ATTACHMENT_BYTES) {
    await storage.remove([d.path]);
    throw new DomainError("invalid_file", check.ok ? "Arquivo não aceito." : check.reason);
  }
  await db.insert(sealAttachments).values({
    applicationId: d.applicationId,
    storagePath: d.path,
    originalName: d.originalName,
    fileType: type,
    sizeBytes: bytes.length,
    uploadedBy: actor.userId,
  });
}

export async function removeSealAttachment(db: Db, storage: FileStorage, actor: Actor, attachmentId: string) {
  if (!z.uuid().safeParse(attachmentId).success) throw new DomainError("not_found", "Arquivo não encontrado.");
  const [a] = await db.select().from(sealAttachments).where(eq(sealAttachments.id, attachmentId)).limit(1);
  if (!a) throw new DomainError("not_found", "Arquivo não encontrado.");
  const page = await getApplication(db, actor, a.applicationId);
  if (!page.can.edit) throw new DomainError("state", "O pedido não pode ser alterado agora.");
  await db.delete(sealAttachments).where(eq(sealAttachments.id, a.id));
  await storage.remove([a.storagePath]);
}

export async function sealAttachmentLink(db: Db, storage: FileStorage, actor: Actor, attachmentId: string) {
  if (!z.uuid().safeParse(attachmentId).success) throw new DomainError("not_found", "Arquivo não encontrado.");
  const [a] = await db.select().from(sealAttachments).where(eq(sealAttachments.id, attachmentId)).limit(1);
  if (!a) throw new DomainError("not_found", "Arquivo não encontrado.");
  const page = await getApplication(db, actor, a.applicationId);
  if (!page.attachments.some((x) => x.id === a.id)) throw new DomainError("not_found", "Arquivo não encontrado.");
  return storage.downloadUrl(a.storagePath, { expiresIn: 60, fileName: a.originalName });
}

// ---------------------------------------------------------------------------
// Gestão (equipe Centauri)
// ---------------------------------------------------------------------------

export async function listApplicationsForAdmin(db: Db, actor: Actor) {
  authorize(actor, "seal.manage");
  return db
    .select({
      id: sealApplications.id,
      status: sealApplications.status,
      submittedAt: sealApplications.submittedAt,
      decidedAt: sealApplications.decidedAt,
      level: sealApplications.level,
      score: sealApplications.score,
      school: organizations.name,
      reviews: sql<number>`(select count(*)::int from public.seal_reviews r where r.application_id = public.seal_applications.id)`,
      submittedReviews: sql<number>`(select count(*)::int from public.seal_reviews r where r.application_id = public.seal_applications.id and r.submitted_at is not null)`,
    })
    .from(sealApplications)
    .innerJoin(organizations, eq(organizations.id, sealApplications.schoolId))
    .where(ne(sealApplications.status, "draft"))
    .orderBy(desc(sealApplications.updatedAt))
    .limit(300);
}

export async function screenApplication(db: Db, actor: Actor, input: { id: string; accept: boolean; note?: string }) {
  authorize(actor, "seal.manage");
  const app = await loadApplication(db, input.id);
  if (app.status !== "submitted") throw new DomainError("state", "O pedido não está em conferência.");
  const note = input.accept
    ? null
    : parseInput(z.string().trim().min(5, "Explique o que falta.").max(2000), input.note ?? "");
  await db.transaction(async (tx) => {
    await tx
      .update(sealApplications)
      .set(
        input.accept
          ? { status: "in_review" }
          : { status: "returned", returnedNote: note, returnedCount: app.returnedCount + 1 },
      )
      .where(eq(sealApplications.id, app.id));
    await history(tx, app.id, actor.userId, input.accept ? "accepted" : "returned", note);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: input.accept ? "seal.application.accept" : "seal.application.return",
      targetType: "seal_application",
      targetId: app.id,
      organizationId: app.schoolId,
    });
    await notify(tx, await schoolAdminIds(tx, app.schoolId), {
      kind: "seal.screened",
      title: input.accept ? "Pedido do Selo aceito para avaliação" : "Pedido do Selo devolvido para complementar",
      body: note ?? undefined,
      link: `/selo/pedido/${app.id}`,
    });
  });
}

/**
 * Conflito de interesse: além da regra da matriz (não avalia escola da qual
 * participa), também não avalia quem participou dela nos últimos 2 anos.
 */
export async function evaluatorConflict(db: Db, evaluatorId: string, school: OrganizationRef, now = new Date()) {
  const evaluator = await loadActor(db, evaluatorId);
  const d = decide(evaluator, "seal.evaluate", schoolResource(school));
  if (!d.allowed) return d.reason;
  // Organizações da escola: ela e as abaixo dela (clubes).
  const children = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.parentId, school.id));
  const tree = [school.id, ...children.map((c) => c.id)];
  const since = new Date(now.getTime() - PAST_MEMBERSHIP_YEARS * 365 * DAY);
  const [past] = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, evaluatorId),
        inArray(memberships.organizationId, tree),
        or(ne(memberships.status, "removed"), gt(memberships.updatedAt, since)),
      ),
    )
    .limit(1);
  if (past) return "participou da escola nos últimos 2 anos";
  return null;
}

export async function assignEvaluator(db: Db, actor: Actor, input: { applicationId: string; evaluatorId: string }) {
  authorize(actor, "seal.manage");
  const app = await loadApplication(db, input.applicationId);
  await assertNotPendingEvaluator(db, actor, app.id);
  if (!z.uuid().safeParse(input.evaluatorId).success) throw new DomainError("not_found", "Avaliador não encontrado.");
  const reviews = await db
    .select()
    .from(sealReviews)
    .where(eq(sealReviews.applicationId, app.id))
    .orderBy(asc(sealReviews.assignedAt));
  const [version] = await db
    .select()
    .from(sealCriteriaVersions)
    .where(eq(sealCriteriaVersions.id, app.versionId))
    .limit(1);
  const initial = reviews.filter((r) => r.stage === "initial");
  let stage: "initial" | "tiebreak" | "appeal";
  if (app.status === "appealed") {
    if (reviews.some((r) => r.stage === "appeal")) throw new DomainError("state", "O recurso já tem avaliador.");
    stage = "appeal";
  } else if (app.status === "in_review") {
    if (initial.length < 2) stage = "initial";
    else {
      const totals = initial.filter((r) => r.submittedAt).map((r) => Number(r.total));
      if (totals.length < 2) throw new DomainError("state", "Aguarde as duas avaliações.");
      if (!needsTiebreak(totals, version!.divergenceThreshold))
        throw new DomainError("state", "As avaliações não divergem: não precisa de terceiro avaliador.");
      if (reviews.some((r) => r.stage === "tiebreak")) throw new DomainError("state", "Já há terceiro avaliador.");
      stage = "tiebreak";
    }
  } else throw new DomainError("state", "O pedido não está em avaliação.");
  if (reviews.some((r) => r.evaluatorId === input.evaluatorId))
    throw new DomainError("conflict", "Esta pessoa já avaliou este pedido.");
  const school = await schoolRef(db, app.schoolId);
  const conflict = await evaluatorConflict(db, input.evaluatorId, school);
  if (conflict) throw new DomainError("conflict", `Não pode avaliar: ${conflict}.`);
  await db.transaction(async (tx) => {
    await tx.insert(sealReviews).values({
      applicationId: app.id,
      evaluatorId: input.evaluatorId,
      stage,
      assignedBy: actor.userId,
    });
    await history(tx, app.id, actor.userId, `assigned.${stage}`);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "seal.evaluator.assign",
      targetType: "seal_application",
      targetId: app.id,
      organizationId: app.schoolId,
      details: { evaluatorId: input.evaluatorId, stage },
    });
    await notify(tx, [input.evaluatorId], {
      kind: "seal.assigned",
      title: "Você foi designado para avaliar um pedido do Selo",
      link: `/selo/pedido/${app.id}`,
    });
  });
}

// Avaliação (avaliador) ----------------------------------------------------------

async function loadMyReview(db: Db, actor: Actor, reviewId: string) {
  if (!actor.userId || !z.uuid().safeParse(reviewId).success)
    throw new DomainError("not_found", "Avaliação não encontrada.");
  const [r] = await db
    .select()
    .from(sealReviews)
    .where(and(eq(sealReviews.id, reviewId), eq(sealReviews.evaluatorId, actor.userId)))
    .limit(1);
  if (!r) throw new DomainError("not_found", "Avaliação não encontrada.");
  const app = await loadApplication(db, r.applicationId);
  const school = await schoolRef(db, app.schoolId);
  // A cada passo: o avaliador continua designado e sem conflito.
  authorize(actor, "seal.evaluate", schoolResource(school));
  return { review: r, app, school };
}

export async function declareNoConflict(db: Db, actor: Actor, reviewId: string) {
  const { review, app } = await loadMyReview(db, actor, reviewId);
  if (review.conflictDeclaredAt) return;
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.update(sealReviews).set({ conflictDeclaredAt: now }).where(eq(sealReviews.id, review.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "seal.conflict.declare",
      targetType: "seal_application",
      targetId: app.id,
      organizationId: app.schoolId,
    });
  });
}

/** Evaluator recusa por conflito: a equipe designa outra pessoa. */
export async function declineReview(db: Db, actor: Actor, reviewId: string, reason: string) {
  const { review, app } = await loadMyReview(db, actor, reviewId);
  if (review.submittedAt) throw new DomainError("state", "Avaliação já enviada.");
  const why = parseInput(z.string().trim().min(5, "Explique o motivo.").max(500), reason);
  await db.transaction(async (tx) => {
    await tx.delete(sealReviews).where(eq(sealReviews.id, review.id));
    await history(tx, app.id, actor.userId, "evaluator.declined", why);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "seal.evaluator.decline",
      targetType: "seal_application",
      targetId: app.id,
      organizationId: app.schoolId,
      details: { reason: why },
    });
    await notify(tx, await platformTeamIds(tx, ["centauri_admin", "super_admin"]), {
      kind: "seal.declined",
      title: "Avaliador recusou um pedido do Selo",
      body: why,
      link: `/selo/pedido/${app.id}`,
    });
  });
}

const reviewSchema = z.object({
  reviewId: z.uuid(),
  scores: z.record(z.string(), z.union([z.literal(0), z.literal(1), z.literal(2)])),
  comments: z.record(z.string(), z.string().trim().max(2000, "Comentário com até 2.000 caracteres.")).default({}),
  opinion: z.string().trim().max(4000, "Parecer com até 4.000 caracteres.").default(""),
  submit: z.boolean().default(false),
});

export async function saveReview(db: Db, actor: Actor, input: z.input<typeof reviewSchema>) {
  const d = parseInput(reviewSchema, input);
  const { review, app } = await loadMyReview(db, actor, d.reviewId);
  if (!review.conflictDeclaredAt)
    throw new DomainError("conflict", "Declare antes a ausência de conflito de interesse.");
  if (review.submittedAt) throw new DomainError("state", "Avaliação já enviada.");
  if (!["in_review", "appealed"].includes(app.status))
    throw new DomainError("state", "O pedido não está em avaliação.");
  const criteria = await versionCriteria(db, app.versionId);
  const ids = new Set(criteria.map((c) => c.id));
  const scores = Object.fromEntries(Object.entries(d.scores).filter(([k]) => ids.has(k))) as Record<string, Score>;
  const comments = Object.fromEntries(Object.entries(d.comments).filter(([k, v]) => ids.has(k) && v));
  let problem: string | null = null;
  if (d.submit) {
    const missing = criteria.filter((c) => scores[c.id] === undefined);
    if (missing.length) problem = `dê nota a todos os critérios (faltam ${missing.length})`;
    else if (d.opinion.length < 20) problem = "escreva o parecer (pelo menos 20 caracteres)";
  }
  const submit = d.submit && !problem;
  const total = reviewTotal(criteria, scores);
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(sealReviews)
      .set({ scores, comments, opinion: d.opinion || null, total, submittedAt: submit ? now : null })
      .where(eq(sealReviews.id, review.id));
    if (submit) {
      await history(tx, app.id, actor.userId, `review.submitted.${review.stage}`);
      await recordAudit(tx, {
        actorId: actor.userId,
        action: "seal.review.submit",
        targetType: "seal_application",
        targetId: app.id,
        organizationId: app.schoolId,
        details: { stage: review.stage, total },
      });
      await notify(tx, await platformTeamIds(tx, ["centauri_admin", "super_admin"]), {
        kind: "seal.review",
        title: "Avaliação do Selo enviada",
        link: `/selo/pedido/${app.id}`,
      });
    }
  });
  // Nada se perde: as notas ficam salvas como rascunho mesmo quando falta algo para enviar.
  if (problem) throw new DomainError("incomplete", `Rascunho salvo, mas para enviar ${problem}.`);
  return { total };
}

export async function myAssignments(db: Db, actor: Actor) {
  if (!actor.userId) return [];
  return db
    .select({
      reviewId: sealReviews.id,
      applicationId: sealReviews.applicationId,
      stage: sealReviews.stage,
      submittedAt: sealReviews.submittedAt,
      assignedAt: sealReviews.assignedAt,
      school: organizations.name,
      status: sealApplications.status,
    })
    .from(sealReviews)
    .innerJoin(sealApplications, eq(sealApplications.id, sealReviews.applicationId))
    .innerJoin(organizations, eq(organizations.id, sealApplications.schoolId))
    .where(eq(sealReviews.evaluatorId, actor.userId))
    .orderBy(desc(sealReviews.assignedAt));
}

/** Quem tem avaliação pendente no pedido não o conduz pela equipe (independência). */
async function assertNotPendingEvaluator(db: Db, actor: Actor, applicationId: string) {
  if (!actor.userId) return;
  const [r] = await db
    .select({ id: sealReviews.id })
    .from(sealReviews)
    .where(
      and(
        eq(sealReviews.applicationId, applicationId),
        eq(sealReviews.evaluatorId, actor.userId),
        isNull(sealReviews.submittedAt),
      ),
    )
    .limit(1);
  if (r) throw new DomainError("conflict", "Você avalia este pedido: outra pessoa da equipe conduz esta etapa.");
}

// Resultado, recurso e situação do Selo ---------------------------------------

function addMonthsUtc(d: Date, months: number) {
  const r = new Date(d);
  r.setUTCMonth(r.getUTCMonth() + months);
  return r;
}

/** Prévia do resultado para a equipe (sem gravar). */
export async function previewResult(db: Db, actor: Actor, id: string) {
  authorize(actor, "seal.manage");
  const app = await loadApplication(db, id);
  const [version] = await db
    .select()
    .from(sealCriteriaVersions)
    .where(eq(sealCriteriaVersions.id, app.versionId))
    .limit(1);
  const criteria = await versionCriteria(db, app.versionId);
  const reviews = await db
    .select()
    .from(sealReviews)
    .where(and(eq(sealReviews.applicationId, app.id), isNotNull(sealReviews.submittedAt)))
    .orderBy(asc(sealReviews.submittedAt));
  const toInput = (r: (typeof reviews)[number]) => ({
    scores: r.scores as Record<string, Score>,
    total: Number(r.total),
  });
  if (app.status === "appealed") {
    const appealReview = reviews.find((r) => r.stage === "appeal");
    if (!appealReview) return { ready: false as const, reason: "Aguardando a avaliação do recurso." };
    return { ready: true as const, ...consolidate(criteria, version!.levels, [toInput(appealReview)]) };
  }
  if (app.status !== "in_review") return { ready: false as const, reason: "O pedido não está em avaliação." };
  const initial = reviews.filter((r) => r.stage === "initial");
  if (initial.length < 2) return { ready: false as const, reason: "Aguardando as duas avaliações." };
  const totals = initial.map((r) => Number(r.total));
  const tiebreak = reviews.find((r) => r.stage === "tiebreak");
  if (needsTiebreak(totals, version!.divergenceThreshold) && !tiebreak)
    return {
      ready: false as const,
      reason: `As avaliações divergem em mais de ${version!.divergenceThreshold} pontos: designe um terceiro avaliador.`,
    };
  const used = tiebreak ? [...initial, tiebreak] : initial;
  return { ready: true as const, ...consolidate(criteria, version!.levels, used.map(toInput)) };
}

/** A equipe confirma o resultado (com parecer consolidado) e a escola é avisada. */
export async function decideApplication(
  db: Db,
  actor: Actor,
  input: { id: string; opinion: string },
  now = new Date(),
) {
  authorize(actor, "seal.manage");
  const opinion = parseInput(
    z.string().trim().min(20, "Escreva o parecer (pelo menos 20 caracteres).").max(4000),
    input.opinion,
  );
  const app = await loadApplication(db, input.id);
  await assertNotPendingEvaluator(db, actor, app.id);
  const preview = await previewResult(db, actor, app.id);
  if (!preview.ready) throw new DomainError("not_ready", preview.reason);
  const [version] = await db
    .select()
    .from(sealCriteriaVersions)
    .where(eq(sealCriteriaVersions.id, app.versionId))
    .limit(1);
  const appeal = app.status === "appealed";
  await db.transaction(async (tx) => {
    await tx
      .update(sealApplications)
      .set({
        status: appeal ? "closed" : "decided",
        score: preview.score,
        level: preview.level,
        opinion,
        decidedBy: actor.userId,
        decidedAt: now,
      })
      .where(eq(sealApplications.id, app.id));
    const [existing] = await tx.select().from(sealAwards).where(eq(sealAwards.applicationId, app.id)).limit(1);
    if (preview.level) {
      if (existing) {
        // Recurso mudou o nível: o Selo do pedido é atualizado (validade mantida).
        await tx
          .update(sealAwards)
          .set({
            level: preview.level,
            score: preview.score,
            status: "active",
            statusReason: null,
            statusChangedAt: now,
          })
          .where(eq(sealAwards.id, existing.id));
      } else {
        // O novo Selo substitui o anterior da escola.
        await tx
          .update(sealAwards)
          .set({ status: "expired", statusReason: "Substituído por nova avaliação", statusChangedAt: now })
          .where(and(eq(sealAwards.schoolId, app.schoolId), inArray(sealAwards.status, ["active", "suspended"])));
        await tx.insert(sealAwards).values({
          applicationId: app.id,
          schoolId: app.schoolId,
          level: preview.level,
          score: preview.score,
          code: generateValidationCode(),
          awardedAt: now,
          validUntil: addMonthsUtc(now, version!.validityMonths),
        });
      }
    } else if (existing) {
      await tx
        .update(sealAwards)
        .set({ status: "cancelled", statusReason: "Resultado do recurso", statusChangedAt: now })
        .where(eq(sealAwards.id, existing.id));
    }
    await history(tx, app.id, actor.userId, appeal ? "appeal.decided" : "decided", opinion);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: appeal ? "seal.appeal.decide" : "seal.application.decide",
      targetType: "seal_application",
      targetId: app.id,
      organizationId: app.schoolId,
      details: { score: preview.score, level: preview.level, failedMandatory: preview.failedMandatory },
    });
    await notify(tx, await schoolAdminIds(tx, app.schoolId), {
      kind: "seal.decided",
      title: preview.level ? `Selo Centauri concedido: ${preview.level}` : "Resultado da avaliação do Selo",
      link: `/selo/pedido/${app.id}`,
    });
  });
}

export async function appealApplication(db: Db, actor: Actor, input: { id: string; text: string }) {
  const text = parseInput(
    z.string().trim().min(20, "Explique o recurso (pelo menos 20 caracteres).").max(4000),
    input.text,
  );
  const page = await getApplication(db, actor, input.id);
  if (!page.can.appeal) throw new DomainError("state", "O prazo de recurso terminou ou o pedido não admite recurso.");
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(sealApplications)
      .set({ status: "appealed", appealText: text, appealedAt: now })
      .where(eq(sealApplications.id, input.id));
    await history(tx, input.id, actor.userId, "appealed", text);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "seal.appeal",
      targetType: "seal_application",
      targetId: input.id,
      organizationId: page.school.id,
    });
    await notify(
      tx,
      await platformTeamIds(tx, ["centauri_admin", "super_admin"]),
      { kind: "seal.appeal", title: `Recurso do Selo: ${page.school.name}`, link: `/selo/pedido/${input.id}` },
      actor.userId,
    );
  });
}

export async function setAwardStatus(
  db: Db,
  actor: Actor,
  input: { awardId: string; status: "active" | "suspended" | "cancelled"; reason: string },
) {
  authorize(actor, "seal.manage");
  const reason = parseInput(z.string().trim().min(5, "Explique o motivo.").max(1000), input.reason);
  if (!z.uuid().safeParse(input.awardId).success) throw new DomainError("not_found", "Selo não encontrado.");
  const [a] = await db.select().from(sealAwards).where(eq(sealAwards.id, input.awardId)).limit(1);
  if (!a) throw new DomainError("not_found", "Selo não encontrado.");
  if (a.status === "cancelled" || a.status === "expired")
    throw new DomainError("state", "Selo cancelado ou vencido não muda.");
  if (input.status === "active" && a.validUntil < new Date()) throw new DomainError("state", "O Selo já venceu.");
  await db.transaction(async (tx) => {
    await tx
      .update(sealAwards)
      .set({ status: input.status, statusReason: reason, statusChangedAt: new Date() })
      .where(eq(sealAwards.id, a.id));
    await history(tx, a.applicationId, actor.userId, `award.${input.status}`, reason);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: `seal.award.${input.status}`,
      targetType: "seal_award",
      targetId: a.id,
      organizationId: a.schoolId,
      details: { reason },
    });
    await notify(tx, await schoolAdminIds(tx, a.schoolId), {
      kind: "seal.award",
      title:
        input.status === "active"
          ? "Selo Centauri reativado"
          : input.status === "suspended"
            ? "Selo Centauri suspenso"
            : "Selo Centauri cancelado",
      body: reason,
      link: `/selo/pedido/${a.applicationId}`,
    });
  });
}

/** Rotina diária: Selo passado da validade vira vencido. */
export async function expireSealAwards(db: Db, now = new Date()) {
  const rows = await db
    .update(sealAwards)
    .set({ status: "expired", statusReason: "Validade encerrada", statusChangedAt: now })
    .where(and(inArray(sealAwards.status, ["active", "suspended"]), lt(sealAwards.validUntil, now)))
    .returning({ id: sealAwards.id, schoolId: sealAwards.schoolId, applicationId: sealAwards.applicationId });
  for (const r of rows) {
    await notify(db, await schoolAdminIds(db, r.schoolId), {
      kind: "seal.expired",
      title: "O Selo Centauri da escola venceu",
      body: "Peça uma nova avaliação para renovar.",
      link: "/selo",
    });
  }
  return { expired: rows.length };
}

// Público ------------------------------------------------------------------------

/** Escolas com Selo vigente (página pública). */
export async function listActiveAwards(db: Db, now = new Date()) {
  return db
    .select({
      code: sealAwards.code,
      level: sealAwards.level,
      awardedAt: sealAwards.awardedAt,
      validUntil: sealAwards.validUntil,
      school: organizations.name,
      slug: organizations.slug,
    })
    .from(sealAwards)
    .innerJoin(organizations, eq(organizations.id, sealAwards.schoolId))
    .where(and(eq(sealAwards.status, "active"), gt(sealAwards.validUntil, now)))
    .orderBy(asc(organizations.name));
}

/** Verificação pública do Selo pelo código. */
export async function verifyAward(db: Db, rawCode: string, now = new Date()) {
  const code = normalizeCode(rawCode);
  if (!code) return null;
  const [a] = await db
    .select({
      code: sealAwards.code,
      level: sealAwards.level,
      status: sealAwards.status,
      awardedAt: sealAwards.awardedAt,
      validUntil: sealAwards.validUntil,
      school: organizations.name,
      slug: organizations.slug,
    })
    .from(sealAwards)
    .innerJoin(organizations, eq(organizations.id, sealAwards.schoolId))
    .where(eq(sealAwards.code, code))
    .limit(1);
  if (!a) return null;
  return { ...a, status: a.status === "active" && a.validUntil < now ? ("expired" as const) : a.status };
}

/** Selo vigente de uma escola (para a página da organização). */
export async function schoolSeal(db: Db, schoolId: string, now = new Date()) {
  const [a] = await db
    .select({ code: sealAwards.code, level: sealAwards.level, validUntil: sealAwards.validUntil })
    .from(sealAwards)
    .where(and(eq(sealAwards.schoolId, schoolId), eq(sealAwards.status, "active"), gt(sealAwards.validUntil, now)))
    .limit(1);
  return a ?? null;
}

export async function sealStats(db: Db) {
  const [row] = await db
    .select({ n: count() })
    .from(sealAwards)
    .where(and(eq(sealAwards.status, "active"), gt(sealAwards.validUntil, new Date())));
  return { activeAwards: row?.n ?? 0 };
}
