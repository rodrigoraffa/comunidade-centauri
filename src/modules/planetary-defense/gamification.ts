import { and, asc, count, desc, eq, inArray, isNotNull, sql, sum } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import {
  asteroidAchievements,
  asteroidActivities,
  asteroidCampaigns,
  asteroidDetectionCredits,
  asteroidDetections,
  asteroidMemberPrefs,
  asteroidParticipants,
  asteroidSettings,
  asteroidTeams,
  asteroidUserAchievements,
  asteroidVideoProgress,
  asteroidXpRules,
  asteroidXpTransactions,
  minorAccounts,
  profiles,
  ASTEROID_ACHIEVEMENT_CRITERIA,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { ageBandFor } from "@/modules/minors";
import { notify } from "@/modules/notifications";
import { authorize, type Actor } from "@/modules/permissions";
import { rankingName, unlockedAchievementIds, type MemberStats } from "./rules";

/**
 * Gamificação da Defesa Planetária (D-046). XP é pontuação de engajamento da
 * comunidade, nunca reconhecimento científico oficial. Lançamentos são somente
 * inserção; participantes nunca lançam, validam ou alteram a própria pontuação:
 * o XP entra por regra automática do sistema (treinamento) ou pela coordenação.
 */

const uuid = z.uuid("Registro não encontrado.");

export async function xpRule(db: Db, key: string) {
  const [rule] = await db.select().from(asteroidXpRules).where(eq(asteroidXpRules.key, key));
  return rule ?? null;
}

/**
 * Lança XP de uma regra para o usuário. `source` impede pontuar duas vezes a mesma
 * origem. Regra inativa ou de 0 ponto não lança nada. Devolve os pontos lançados.
 */
export async function awardRuleXp(
  db: Db,
  input: { userId: string; ruleKey: string; source: string; campaignId?: string | null; createdBy?: string | null },
): Promise<number> {
  const rule = await xpRule(db, input.ruleKey);
  if (!rule || !rule.active || rule.points <= 0) return 0;
  const inserted = await db
    .insert(asteroidXpTransactions)
    .values({
      userId: input.userId,
      points: rule.points,
      ruleKey: rule.key,
      campaignId: input.campaignId ?? null,
      source: input.source,
      reason: rule.label,
      createdBy: input.createdBy ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: asteroidXpTransactions.id });
  return inserted.length > 0 ? rule.points : 0;
}

// ---------------------------------------------------------------------------
// Números do participante e conquistas
// ---------------------------------------------------------------------------

export async function memberStats(db: Db, userId: string): Promise<MemberStats> {
  const [[training], [joined], [validated], [detections], [xp]] = await Promise.all([
    db.select({ n: count() }).from(asteroidVideoProgress).where(eq(asteroidVideoProgress.userId, userId)),
    db
      .select({ n: count() })
      .from(asteroidParticipants)
      .where(and(eq(asteroidParticipants.userId, userId), eq(asteroidParticipants.status, "active"))),
    db
      .select({ n: count() })
      .from(asteroidParticipants)
      .where(
        and(
          eq(asteroidParticipants.userId, userId),
          eq(asteroidParticipants.status, "active"),
          isNotNull(asteroidParticipants.validatedAt),
        ),
      ),
    db
      .select({ n: sql<number>`count(distinct ${asteroidDetections.id})::int` })
      .from(asteroidDetectionCredits)
      .innerJoin(asteroidDetections, eq(asteroidDetections.id, asteroidDetectionCredits.detectionId))
      .innerJoin(asteroidParticipants, eq(asteroidParticipants.id, asteroidDetectionCredits.participantId))
      .where(and(eq(asteroidParticipants.userId, userId), isNotNull(asteroidDetections.validatedAt))),
    db
      .select({ total: sum(asteroidXpTransactions.points) })
      .from(asteroidXpTransactions)
      .where(eq(asteroidXpTransactions.userId, userId)),
  ]);
  return {
    trainingCompleted: training?.n ?? 0,
    campaignsJoined: joined?.n ?? 0,
    campaignsValidated: validated?.n ?? 0,
    detectionsValidated: detections?.n ?? 0,
    xpTotal: Number(xp?.total ?? 0),
  };
}

/**
 * Confere as conquistas automáticas do usuário e grava as novas (nunca tira uma
 * conquista já ganha). Avisa a pessoa de cada nova conquista. Devolve os nomes.
 */
export async function evaluateAchievements(db: Db, userId: string): Promise<string[]> {
  const [stats, all, mine] = await Promise.all([
    memberStats(db, userId),
    db.select().from(asteroidAchievements),
    db
      .select({ id: asteroidUserAchievements.achievementId })
      .from(asteroidUserAchievements)
      .where(eq(asteroidUserAchievements.userId, userId)),
  ]);
  const have = new Set(mine.map((m) => m.id));
  const fresh = unlockedAchievementIds(stats, all).filter((id) => !have.has(id));
  if (fresh.length === 0) return [];
  await db
    .insert(asteroidUserAchievements)
    .values(fresh.map((achievementId) => ({ userId, achievementId })))
    .onConflictDoNothing();
  const names = all.filter((a) => fresh.includes(a.id)).map((a) => a.name);
  for (const name of names) {
    await notify(db, [userId], {
      kind: "planetary.achievement",
      title: `Nova conquista: ${name}`,
      body: "Veja sua galeria de medalhas na Defesa Planetária.",
      link: "/defesa-planetaria/conquistas",
    });
  }
  return names;
}

/** Galeria: todas as conquistas ativas, com as do usuário desbloqueadas. */
export async function achievementGallery(db: Db, userId: string | null) {
  const all = await db
    .select()
    .from(asteroidAchievements)
    .where(eq(asteroidAchievements.active, true))
    .orderBy(asc(asteroidAchievements.position), asc(asteroidAchievements.name));
  const mine = userId
    ? await db
        .select({ id: asteroidUserAchievements.achievementId, awardedAt: asteroidUserAchievements.awardedAt })
        .from(asteroidUserAchievements)
        .where(eq(asteroidUserAchievements.userId, userId))
    : [];
  const byId = new Map(mine.map((m) => [m.id, m.awardedAt]));
  return all.map((a) => ({ ...a, unlockedAt: byId.get(a.id) ?? null }));
}

// ---------------------------------------------------------------------------
// Painel do participante
// ---------------------------------------------------------------------------

export async function xpHistory(db: Db, userId: string, limit = 30) {
  return db
    .select({
      id: asteroidXpTransactions.id,
      points: asteroidXpTransactions.points,
      reason: asteroidXpTransactions.reason,
      createdAt: asteroidXpTransactions.createdAt,
      campaignTitle: asteroidCampaigns.title,
    })
    .from(asteroidXpTransactions)
    .leftJoin(asteroidCampaigns, eq(asteroidCampaigns.id, asteroidXpTransactions.campaignId))
    .where(eq(asteroidXpTransactions.userId, userId))
    .orderBy(desc(asteroidXpTransactions.id))
    .limit(limit);
}

export async function myActivities(db: Db, userId: string) {
  return db
    .select({
      id: asteroidActivities.id,
      description: asteroidActivities.description,
      status: asteroidActivities.status,
      createdAt: asteroidActivities.createdAt,
      ruleLabel: asteroidXpRules.label,
      campaignTitle: asteroidCampaigns.title,
    })
    .from(asteroidActivities)
    .innerJoin(asteroidXpRules, eq(asteroidXpRules.key, asteroidActivities.ruleKey))
    .leftJoin(asteroidCampaigns, eq(asteroidCampaigns.id, asteroidActivities.campaignId))
    .where(eq(asteroidActivities.userId, userId))
    .orderBy(desc(asteroidActivities.createdAt))
    .limit(50);
}

export async function rankingPreference(db: Db, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ show: asteroidMemberPrefs.showInRanking })
    .from(asteroidMemberPrefs)
    .where(eq(asteroidMemberPrefs.userId, userId));
  return row?.show ?? true;
}

export async function setRankingPreference(db: Db, actor: Actor, show: boolean) {
  authorize(actor, "planetary.member");
  await db
    .insert(asteroidMemberPrefs)
    .values({ userId: actor.userId!, showInRanking: show })
    .onConflictDoUpdate({ target: asteroidMemberPrefs.userId, set: { showInRanking: show, updatedAt: new Date() } });
}

// ---------------------------------------------------------------------------
// Ranking (opcional; desligado por padrão)
// ---------------------------------------------------------------------------

export async function rankingEnabled(db: Db): Promise<boolean> {
  const [row] = await db.select({ on: asteroidSettings.rankingEnabled }).from(asteroidSettings);
  return row?.on ?? false;
}

/**
 * Ranking individual e por equipes. Valoriza participação, aprendizagem e
 * colaboração: soma do XP (treinamento, atividades, participação validada) e
 * número de conquistas. Menores e quem preferiu não aparecer ficam como
 * "Participante reservado".
 */
export async function ranking(db: Db, actor: Actor, limit = 50) {
  authorize(actor, "planetary.member");
  if (!(await rankingEnabled(db))) return null;
  const totals = await db
    .select({
      userId: asteroidXpTransactions.userId,
      xp: sql<number>`sum(${asteroidXpTransactions.points})::int`,
      displayName: profiles.displayName,
      showInRanking: asteroidMemberPrefs.showInRanking,
      birthDate: minorAccounts.birthDate,
      achievements: sql<number>`(select count(*)::int from public.asteroid_user_achievements ua where ua.user_id = ${asteroidXpTransactions.userId})`,
    })
    .from(asteroidXpTransactions)
    .innerJoin(profiles, eq(profiles.id, asteroidXpTransactions.userId))
    .leftJoin(asteroidMemberPrefs, eq(asteroidMemberPrefs.userId, asteroidXpTransactions.userId))
    .leftJoin(minorAccounts, eq(minorAccounts.userId, asteroidXpTransactions.userId))
    .where(eq(profiles.status, "active"))
    .groupBy(
      asteroidXpTransactions.userId,
      profiles.displayName,
      asteroidMemberPrefs.showInRanking,
      minorAccounts.birthDate,
    )
    .having(sql`sum(${asteroidXpTransactions.points}) > 0`)
    .orderBy(desc(sql`sum(${asteroidXpTransactions.points})`))
    .limit(limit);

  const individuals = totals.map((t, i) => ({
    position: i + 1,
    isMe: t.userId === actor.userId,
    name: rankingName({
      displayName: t.displayName,
      isMinor: t.birthDate ? ageBandFor(t.birthDate) !== "adult" : false,
      showInRanking: t.showInRanking ?? true,
    }),
    xp: t.xp,
    achievements: t.achievements,
  }));

  // Equipes: XP ganho pelos integrantes ativos dentro da campanha da equipe.
  const teams = await db
    .select({
      teamId: asteroidTeams.id,
      name: asteroidTeams.name,
      campaignTitle: asteroidCampaigns.title,
      members: sql<number>`count(distinct ${asteroidParticipants.id})::int`,
      xp: sql<number>`coalesce(sum(${asteroidXpTransactions.points}), 0)::int`,
    })
    .from(asteroidTeams)
    .innerJoin(asteroidCampaigns, eq(asteroidCampaigns.id, asteroidTeams.campaignId))
    .innerJoin(
      asteroidParticipants,
      and(eq(asteroidParticipants.teamId, asteroidTeams.id), eq(asteroidParticipants.status, "active")),
    )
    .leftJoin(
      asteroidXpTransactions,
      and(
        eq(asteroidXpTransactions.userId, asteroidParticipants.userId),
        eq(asteroidXpTransactions.campaignId, asteroidTeams.campaignId),
      ),
    )
    .groupBy(asteroidTeams.id, asteroidTeams.name, asteroidCampaigns.title)
    .orderBy(desc(sql`coalesce(sum(${asteroidXpTransactions.points}), 0)`))
    .limit(limit);

  return { individuals, teams: teams.map((t, i) => ({ ...t, position: i + 1 })) };
}

// ---------------------------------------------------------------------------
// Administração: regras de XP, conquistas, atividades e ajustes
// ---------------------------------------------------------------------------

export async function listXpRules(db: Db) {
  return db.select().from(asteroidXpRules).orderBy(asc(asteroidXpRules.position));
}

const ruleSchema = z.object({
  label: z.string().trim().min(3, "Nome muito curto.").max(120, "Use no máximo 120 caracteres."),
  points: z.coerce.number().int("Use um número inteiro.").min(0, "Mínimo 0.").max(10000, "Máximo 10.000."),
  requiresValidation: z.boolean(),
  active: z.boolean(),
});

export async function saveXpRule(db: Db, actor: Actor, key: string, input: z.input<typeof ruleSchema>) {
  authorize(actor, "planetary.manage");
  const data = parseInput(ruleSchema, input);
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(asteroidXpRules)
      .set(data)
      .where(eq(asteroidXpRules.key, key))
      .returning({ key: asteroidXpRules.key });
    if (updated.length === 0) throw new DomainError("not_found", "Regra não encontrada.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.xp_rule.update",
      targetType: "asteroid_xp_rule",
      targetId: key,
      details: data,
    });
  });
}

export async function listAchievementsForAdmin(db: Db, actor: Actor) {
  authorize(actor, "planetary.manage");
  return db
    .select({
      achievement: asteroidAchievements,
      holders: sql<number>`(select count(*)::int from public.asteroid_user_achievements ua where ua.achievement_id = ${asteroidAchievements.id})`,
    })
    .from(asteroidAchievements)
    .orderBy(asc(asteroidAchievements.position), asc(asteroidAchievements.name));
}

const achievementSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{3,40}$/, "Use de 3 a 40 letras minúsculas, números ou _ (sem acentos)."),
  name: z.string().trim().min(2, "Nome muito curto.").max(80, "Use no máximo 80 caracteres."),
  description: z.string().trim().min(3, "Descreva a conquista.").max(300, "Use no máximo 300 caracteres."),
  icon: z.enum(["radar", "eye", "target", "telescope", "shield", "sparkles", "rocket", "medal", "star", "orbit"], {
    error: "Escolha o ícone.",
  }),
  criterion: z.enum(ASTEROID_ACHIEVEMENT_CRITERIA, { error: "Escolha o critério." }),
  threshold: z.coerce.number().int().min(1, "Mínimo 1.").max(100000, "Máximo 100.000."),
  position: z.coerce.number().int().min(0).max(999).default(0),
  active: z.boolean(),
});
export type AchievementInput = z.input<typeof achievementSchema>;
export const ACHIEVEMENT_ICONS = achievementSchema.shape.icon.options;

export async function saveAchievement(db: Db, actor: Actor, id: string | null, input: AchievementInput) {
  authorize(actor, "planetary.manage");
  const data = parseInput(achievementSchema, input);
  if (id !== null && !uuid.safeParse(id).success) throw new DomainError("not_found", "Conquista não encontrada.");
  return db.transaction(async (tx) => {
    const [clash] = await tx
      .select({ id: asteroidAchievements.id })
      .from(asteroidAchievements)
      .where(eq(asteroidAchievements.key, data.key));
    if (clash && clash.id !== id) throw new DomainError("conflict", "Já existe uma conquista com esse código.");
    const [row] = id
      ? await tx
          .update(asteroidAchievements)
          .set(data)
          .where(eq(asteroidAchievements.id, id))
          .returning({ id: asteroidAchievements.id })
      : await tx.insert(asteroidAchievements).values(data).returning({ id: asteroidAchievements.id });
    if (!row) throw new DomainError("not_found", "Conquista não encontrada.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: id ? "planetary.achievement.update" : "planetary.achievement.create",
      targetType: "asteroid_achievement",
      targetId: row.id,
      details: { key: data.key, criterion: data.criterion, threshold: data.threshold, active: data.active },
    });
    return row.id;
  });
}

/** Concede ou retira uma conquista à mão (ex.: Tripulação de Elite). */
export async function setManualAchievement(
  db: Db,
  actor: Actor,
  input: { userId: string; achievementId: string; grant: boolean },
) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(input.userId).success || !uuid.safeParse(input.achievementId).success)
    throw new DomainError("not_found", "Registro não encontrado.");
  await db.transaction(async (tx) => {
    const [a] = await tx
      .select({ name: asteroidAchievements.name })
      .from(asteroidAchievements)
      .where(eq(asteroidAchievements.id, input.achievementId));
    if (!a) throw new DomainError("not_found", "Conquista não encontrada.");
    if (input.grant) {
      await tx
        .insert(asteroidUserAchievements)
        .values({ userId: input.userId, achievementId: input.achievementId, awardedBy: actor.userId })
        .onConflictDoNothing();
      await notify(tx, [input.userId], {
        kind: "planetary.achievement",
        title: `Nova conquista: ${a.name}`,
        body: "Concedida pela coordenação da Defesa Planetária.",
        link: "/defesa-planetaria/conquistas",
      });
    } else {
      await tx
        .delete(asteroidUserAchievements)
        .where(
          and(
            eq(asteroidUserAchievements.userId, input.userId),
            eq(asteroidUserAchievements.achievementId, input.achievementId),
          ),
        );
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      action: input.grant ? "planetary.achievement.grant" : "planetary.achievement.revoke",
      targetType: "user",
      targetId: input.userId,
      details: { achievementId: input.achievementId },
    });
  });
}

const activitySchema = z.object({
  participantId: uuid,
  ruleKey: z.string().trim().min(3, "Escolha a regra."),
  description: z.string().trim().min(3, "Descreva a atividade.").max(500, "Use no máximo 500 caracteres."),
  validateNow: z.boolean().default(true),
});

/**
 * A coordenação registra uma atividade de um participante (com conta). Validada,
 * lança o XP da regra; pendente, fica na fila de validação.
 */
export async function registerActivity(db: Db, actor: Actor, input: z.input<typeof activitySchema>) {
  authorize(actor, "planetary.manage");
  const data = parseInput(activitySchema, input);
  return db.transaction(async (tx) => {
    const [p] = await tx
      .select({ userId: asteroidParticipants.userId, campaignId: asteroidParticipants.campaignId })
      .from(asteroidParticipants)
      .where(eq(asteroidParticipants.id, data.participantId));
    if (!p) throw new DomainError("not_found", "Participante não encontrado.");
    if (!p.userId) throw new DomainError("no_account", "Este participante não tem conta na plataforma; não há XP.");
    const rule = await xpRule(tx, data.ruleKey);
    if (!rule) throw new DomainError("not_found", "Regra de XP não encontrada.");
    const [row] = await tx
      .insert(asteroidActivities)
      .values({
        userId: p.userId,
        campaignId: p.campaignId,
        ruleKey: rule.key,
        description: data.description,
        status: data.validateNow ? "validated" : "pending",
        decidedBy: data.validateNow ? actor.userId : null,
        decidedAt: data.validateNow ? new Date() : null,
        createdBy: actor.userId,
      })
      .returning({ id: asteroidActivities.id });
    if (data.validateNow) {
      await awardRuleXp(tx, {
        userId: p.userId,
        ruleKey: rule.key,
        source: `activity:${row!.id}`,
        campaignId: p.campaignId,
        createdBy: actor.userId,
      });
      await evaluateAchievements(tx, p.userId);
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.activity.register",
      targetType: "asteroid_activity",
      targetId: row!.id,
      details: { ruleKey: rule.key, validated: data.validateNow },
    });
    return row!.id;
  });
}

export async function pendingActivities(db: Db, actor: Actor) {
  authorize(actor, "planetary.manage");
  return db
    .select({
      id: asteroidActivities.id,
      description: asteroidActivities.description,
      createdAt: asteroidActivities.createdAt,
      ruleLabel: asteroidXpRules.label,
      points: asteroidXpRules.points,
      displayName: profiles.displayName,
      campaignTitle: asteroidCampaigns.title,
    })
    .from(asteroidActivities)
    .innerJoin(asteroidXpRules, eq(asteroidXpRules.key, asteroidActivities.ruleKey))
    .innerJoin(profiles, eq(profiles.id, asteroidActivities.userId))
    .leftJoin(asteroidCampaigns, eq(asteroidCampaigns.id, asteroidActivities.campaignId))
    .where(eq(asteroidActivities.status, "pending"))
    .orderBy(asc(asteroidActivities.createdAt));
}

export async function decideActivity(db: Db, actor: Actor, input: { id: string; approve: boolean }) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(input.id).success) throw new DomainError("not_found", "Atividade não encontrada.");
  await db.transaction(async (tx) => {
    const [a] = await tx
      .update(asteroidActivities)
      .set({ status: input.approve ? "validated" : "rejected", decidedBy: actor.userId, decidedAt: new Date() })
      .where(and(eq(asteroidActivities.id, input.id), eq(asteroidActivities.status, "pending")))
      .returning();
    if (!a) throw new DomainError("not_found", "Atividade não encontrada ou já decidida.");
    if (input.approve) {
      await awardRuleXp(tx, {
        userId: a.userId,
        ruleKey: a.ruleKey,
        source: `activity:${a.id}`,
        campaignId: a.campaignId,
        createdBy: actor.userId,
      });
      await evaluateAchievements(tx, a.userId);
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      action: input.approve ? "planetary.activity.validate" : "planetary.activity.reject",
      targetType: "asteroid_activity",
      targetId: a.id,
    });
  });
}

const adjustSchema = z.object({
  participantId: uuid,
  points: z.coerce
    .number()
    .int("Use um número inteiro.")
    .min(-10000, "Mínimo −10.000.")
    .max(10000, "Máximo 10.000.")
    .refine((v) => v !== 0, "Informe um valor diferente de zero."),
  reason: z.string().trim().min(3, "Explique o ajuste.").max(300, "Use no máximo 300 caracteres."),
});

/** Ajuste manual (positivo ou negativo), sempre como lançamento novo, com motivo. */
export async function adjustXp(db: Db, actor: Actor, input: z.input<typeof adjustSchema>) {
  authorize(actor, "planetary.manage");
  const data = parseInput(adjustSchema, input);
  await db.transaction(async (tx) => {
    const [p] = await tx
      .select({ userId: asteroidParticipants.userId, campaignId: asteroidParticipants.campaignId })
      .from(asteroidParticipants)
      .where(eq(asteroidParticipants.id, data.participantId));
    if (!p?.userId) throw new DomainError("no_account", "Participante sem conta na plataforma.");
    await tx.insert(asteroidXpTransactions).values({
      userId: p.userId,
      points: data.points,
      campaignId: p.campaignId,
      reason: `Ajuste da coordenação: ${data.reason}`,
      createdBy: actor.userId,
    });
    await evaluateAchievements(tx, p.userId);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.xp.adjust",
      targetType: "user",
      targetId: p.userId,
      details: { points: data.points, reason: data.reason },
    });
  });
}

/** Detecções validadas creditam XP a cada participante creditado (com conta). */
export async function awardDetectionXp(db: Db, detectionId: string, actorId: string | null) {
  const credited = await db
    .select({ userId: asteroidParticipants.userId, campaignId: asteroidParticipants.campaignId })
    .from(asteroidDetectionCredits)
    .innerJoin(asteroidParticipants, eq(asteroidParticipants.id, asteroidDetectionCredits.participantId))
    .where(and(eq(asteroidDetectionCredits.detectionId, detectionId), isNotNull(asteroidParticipants.userId)));
  for (const c of credited) {
    await awardRuleXp(db, {
      userId: c.userId!,
      ruleKey: "detection_validated",
      source: `detection:${detectionId}`,
      campaignId: c.campaignId,
      createdBy: actorId,
    });
    await evaluateAchievements(db, c.userId!);
  }
}

/** Usuários com conta numa lista de participantes (para avisos). */
export async function participantUserIds(db: Db, participantIds: string[]) {
  if (participantIds.length === 0) return [];
  const rows = await db
    .select({ userId: asteroidParticipants.userId })
    .from(asteroidParticipants)
    .where(and(inArray(asteroidParticipants.id, participantIds), isNotNull(asteroidParticipants.userId)));
  return rows.map((r) => r.userId!);
}
