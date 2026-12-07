import { and, asc, count, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { moderationActions, organizations, profiles, reports, REPORT_REASONS } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { loadForumContext, locateContent, setContentHidden } from "@/modules/forums";
import { notify, platformTeamIds } from "@/modules/notifications";
import { loadAncestors, loadOrganizationRef } from "@/modules/organizations";
import { authorize, decide, type Actor } from "@/modules/permissions";
import {
  APPEAL_DAYS,
  AUTO_HIDE_THRESHOLD,
  REPORTS_PER_HOUR,
  REPORT_REASON_LABELS,
  SUSPENSION_DAYS,
  WARNING_VALIDITY_MONTHS,
  addMonths,
  dueDateFor,
  priorityFor,
  shouldAutoHide,
  suggestedSanction,
  type ReportReason,
} from "./rules";

export * from "./rules";

const APPEAL_NOTE = `Se discordar, você pode recorrer uma vez em até ${APPEAL_DAYS} dias pela Central de Suporte.`;

// ---------------------------------------------------------------------------
// Denúncias
// ---------------------------------------------------------------------------

const reportSchema = z.object({
  targetType: z.enum(["post", "topic", "organization"]),
  targetId: z.string().uuid(),
  reason: z.enum(REPORT_REASONS, { error: "Escolha um motivo." }),
  details: z.string().trim().max(1000, "Use no máximo 1.000 caracteres.").optional(),
});

/**
 * Registra denúncia. Motivo urgente oculta o conteúdo na hora; três denúncias
 * de pessoas diferentes também ocultam até a análise (Política de moderação).
 */
export async function createReport(db: Db, actor: Actor, input: z.input<typeof reportSchema>) {
  authorize(actor, "report.create");
  const data = parseInput(reportSchema, input);

  // Só denuncia o que consegue ver.
  let organizationId: string | null = null;
  let authorId: string | null = null;
  if (data.targetType === "organization") {
    const ref = await loadOrganizationRef(db, data.targetId);
    if (!ref) throw new DomainError("not_found", "Organização não encontrada.");
    organizationId = null; // Página de organização é analisada pela equipe da plataforma.
  } else {
    const located = await locateContent(db, { type: data.targetType, id: data.targetId });
    if (!located) throw new DomainError("not_found", "Conteúdo não encontrado.");
    const ctx = await loadForumContext(db, actor, located.forumId);
    if (!ctx?.canRead) throw new DomainError("not_found", "Conteúdo não encontrado.");
    if (located.authorId === actor.userId) throw new DomainError("own", "Você não pode denunciar o próprio conteúdo.");
    organizationId = located.organizationId;
    authorId = located.authorId;
  }

  const [recent] = await db
    .select({ n: count() })
    .from(reports)
    .where(and(eq(reports.reporterId, actor.userId!), gt(reports.createdAt, new Date(Date.now() - 3_600_000))));
  if ((recent?.n ?? 0) >= REPORTS_PER_HOUR) {
    throw new DomainError("rate_limited", "Você enviou muitas denúncias em pouco tempo. Tente de novo mais tarde.");
  }

  const priority = priorityFor(data.reason);
  const now = new Date();
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(reports)
      .values({
        targetType: data.targetType,
        targetId: data.targetId,
        organizationId,
        reporterId: actor.userId,
        reason: data.reason,
        details: data.details || null,
        priority,
        dueAt: dueDateFor(priority, now),
      })
      .onConflictDoNothing()
      .returning({ id: reports.id });
    if (!created) throw new DomainError("duplicate", "Você já denunciou este conteúdo. Ele está em análise.");

    let hidden = false;
    if (data.targetType !== "organization") {
      const [distinct] = await tx
        .select({ n: sql<number>`count(distinct ${reports.reporterId})::int` })
        .from(reports)
        .where(
          and(eq(reports.targetType, data.targetType), eq(reports.targetId, data.targetId), eq(reports.status, "open")),
        );
      const located = await locateContent(tx, { type: data.targetType, id: data.targetId });
      if (located && !located.hiddenAt && shouldAutoHide(data.reason, distinct?.n ?? 0)) {
        const why =
          (distinct?.n ?? 0) >= AUTO_HIDE_THRESHOLD
            ? `Oculto automaticamente após ${AUTO_HIDE_THRESHOLD} denúncias, aguardando análise.`
            : "Oculto preventivamente por denúncia urgente, aguardando análise.";
        await setContentHidden(tx, { type: data.targetType, id: data.targetId }, true, why);
        await tx.insert(moderationActions).values({
          kind: "auto_hide",
          actorId: null,
          targetUserId: authorId,
          targetType: data.targetType,
          targetId: data.targetId,
          reportId: created.id,
          reason: why,
        });
        hidden = true;
      }
    }

    // Avisa a equipe da plataforma em denúncias urgentes, e os administradores locais em espaços privados.
    const recipients = new Set<string>();
    if (priority === "urgent" || hidden) {
      for (const id of await platformTeamIds(tx, ["moderator", "centauri_admin", "super_admin"])) recipients.add(id);
    }
    if (organizationId) for (const id of await orgModeratorIds(tx, organizationId)) recipients.add(id);
    await notify(
      tx,
      recipients,
      {
        kind: "moderation.report",
        title: `${priority === "urgent" ? "Denúncia urgente" : "Nova denúncia"}: ${REPORT_REASON_LABELS[data.reason]}`,
        link: "/moderacao",
      },
      actor.userId,
    );
    return { id: created.id, hidden, priority };
  });
}

/** Administradores (de grupo e institucionais) que moderam espaços privados da organização. */
async function orgModeratorIds(db: Db, organizationId: string) {
  const ancestors = (await loadAncestors(db, [organizationId])).get(organizationId) ?? [];
  const rows = await db.execute<{ user_id: string }>(sql`
    select user_id from public.memberships
    where status = 'active' and role in ('group_admin', 'institutional_admin')
      and organization_id in (${sql.join(
        [organizationId, ...ancestors].map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
  `);
  return rows.map((r) => r.user_id);
}

// ---------------------------------------------------------------------------
// Fila de moderação
// ---------------------------------------------------------------------------

/** Organizações cuja fila o ator modera como administrador local. */
function locallyModeratedOrgIds(actor: Actor): Set<string> {
  return new Set(
    actor.memberships
      .filter((m) => m.status === "active" && (m.role === "group_admin" || m.role === "institutional_admin"))
      .map((m) => m.organizationId),
  );
}

export function canSeeModerationQueue(actor: Actor) {
  return decide(actor, "moderation.queue").allowed || locallyModeratedOrgIds(actor).size > 0;
}

export interface QueueItem {
  targetType: "post" | "topic" | "organization";
  targetId: string;
  priority: "urgent" | "high" | "normal";
  dueAt: Date;
  overdue: boolean;
  reasons: ReportReason[];
  reportCount: number;
  organizationId: string | null;
  excerpt: string;
  link: string | null;
  authorName: string | null;
  authorId: string | null;
  hidden: boolean;
  /** Moderador é autor ou denunciante: não pode decidir (política, conflito de interesse). */
  conflict: boolean;
  details: string[];
}

const PRIORITY_ORDER = { urgent: 0, high: 1, normal: 2 } as const;

/** Denúncias abertas agrupadas por conteúdo, mais urgentes e mais antigas primeiro. */
export async function listQueue(db: Db, actor: Actor): Promise<QueueItem[]> {
  const full = decide(actor, "moderation.queue").allowed;
  const local = locallyModeratedOrgIds(actor);
  if (!full && local.size === 0) authorize(actor, "moderation.queue");

  const open = await db.select().from(reports).where(eq(reports.status, "open")).orderBy(asc(reports.dueAt)).limit(500);

  let visible = open;
  if (!full) {
    const orgIds = [...new Set(open.map((r) => r.organizationId).filter((x): x is string => Boolean(x)))];
    const ancestors = await loadAncestors(db, orgIds);
    visible = open.filter(
      (r) =>
        r.organizationId &&
        (local.has(r.organizationId) || (ancestors.get(r.organizationId) ?? []).some((a) => local.has(a))),
    );
  }

  const groups = new Map<string, typeof visible>();
  for (const r of visible) {
    const key = `${r.targetType}:${r.targetId}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(r);
  }

  const items: QueueItem[] = [];
  for (const group of groups.values()) {
    const first = group[0]!;
    const priority = group.reduce<QueueItem["priority"]>(
      (p, r) => (PRIORITY_ORDER[r.priority] < PRIORITY_ORDER[p] ? r.priority : p),
      "normal",
    );
    let excerpt = "";
    let link: string | null = null;
    let authorId: string | null = null;
    let hidden = false;
    if (first.targetType === "organization") {
      const [org] = await db
        .select({ name: organizations.name, slug: organizations.slug, createdBy: organizations.createdBy })
        .from(organizations)
        .where(eq(organizations.id, first.targetId));
      excerpt = org?.name ?? "Organização removida";
      link = org ? `/o/${org.slug}` : null;
      authorId = org?.createdBy ?? null;
    } else {
      const located = await locateContent(db, { type: first.targetType, id: first.targetId });
      excerpt = located ? located.excerpt.slice(0, 280) : "Conteúdo apagado pelo autor";
      link = located ? `/forum/t/${located.topicId}` : null;
      authorId = located?.authorId ?? null;
      hidden = Boolean(located?.hiddenAt);
    }
    const [author] = authorId
      ? await db.select({ name: profiles.displayName }).from(profiles).where(eq(profiles.id, authorId))
      : [];
    const dueAt = group.reduce((d, r) => (r.dueAt < d ? r.dueAt : d), first.dueAt);
    items.push({
      targetType: first.targetType,
      targetId: first.targetId,
      priority,
      dueAt,
      overdue: dueAt.getTime() < Date.now(),
      reasons: [...new Set(group.map((r) => r.reason))],
      reportCount: group.length,
      organizationId: first.organizationId,
      excerpt,
      link,
      authorName: author?.name ?? null,
      authorId,
      hidden,
      conflict: authorId === actor.userId || group.some((r) => r.reporterId === actor.userId),
      details: group.map((r) => r.details).filter((d): d is string => Boolean(d)),
    });
  }
  return items.sort(
    (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.dueAt.getTime() - b.dueAt.getTime(),
  );
}

export async function openReportCount(db: Db, actor: Actor) {
  if (!canSeeModerationQueue(actor)) return 0;
  return (await listQueue(db, actor)).length;
}

// ---------------------------------------------------------------------------
// Decisão sobre denúncias
// ---------------------------------------------------------------------------

const resolveSchema = z.object({
  targetType: z.enum(["post", "topic", "organization"]),
  targetId: z.string().uuid(),
  decision: z.enum(["keep", "hide"]),
  note: z.string().trim().min(3, "Explique a decisão em poucas palavras.").max(1000),
});

/**
 * Decide todas as denúncias abertas de um conteúdo: manter (reexibe se estava
 * oculto automaticamente) ou ocultar. Quem é autor ou denunciante não decide.
 */
export async function resolveReports(db: Db, actor: Actor, input: z.input<typeof resolveSchema>) {
  const data = parseInput(resolveSchema, input);
  const open = await db
    .select()
    .from(reports)
    .where(
      and(eq(reports.targetType, data.targetType), eq(reports.targetId, data.targetId), eq(reports.status, "open")),
    );
  if (open.length === 0) throw new DomainError("not_found", "Não há denúncias abertas para este conteúdo.");

  let authorId: string | null = null;
  let organizationId: string | null = null;
  let link: string | undefined;
  if (data.targetType === "organization") {
    // Páginas de organização: só a equipe da plataforma decide; ocultar a página é feito no painel.
    if (authorize(actor, "moderation.queue").scope !== "full") {
      throw new DomainError("forbidden", "Só a equipe da plataforma analisa páginas de organização.");
    }
    if (data.decision === "hide") {
      throw new DomainError("not_supported", "Para retirar uma página do ar, use o painel administrativo.");
    }
  } else {
    const located = await locateContent(db, { type: data.targetType, id: data.targetId });
    if (!located) {
      // Conteúdo apagado pelo autor: só encerra as denúncias.
      if (!canSeeModerationQueue(actor)) authorize(actor, "moderation.queue");
    } else {
      const ctx = await loadForumContext(db, actor, located.forumId);
      if (!ctx) throw new DomainError("not_found", "Fórum não encontrado.");
      authorize(actor, "post.moderate", ctx.resource);
      authorId = located.authorId;
      organizationId = located.organizationId;
      link = `/forum/t/${located.topicId}`;
    }
  }

  if (authorId === actor.userId || open.some((r) => r.reporterId === actor.userId)) {
    throw new DomainError("conflict", "Você é parte neste caso. Outra pessoa da moderação precisa decidir.");
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(reports)
      .set({
        status: data.decision === "hide" ? "resolved" : "dismissed",
        resolvedBy: actor.userId,
        resolvedAt: now,
        resolution: data.note,
      })
      .where(
        inArray(
          reports.id,
          open.map((r) => r.id),
        ),
      );

    if (data.targetType !== "organization") {
      const target = { type: data.targetType, id: data.targetId };
      const located = await locateContent(tx, target);
      if (located) {
        if (data.decision === "hide") {
          await setContentHidden(tx, target, true, data.note);
        } else if (located.hiddenAt) {
          await setContentHidden(tx, target, false, null);
        }
        await tx.insert(moderationActions).values({
          kind: data.decision === "hide" ? "hide" : "unhide",
          actorId: actor.userId,
          targetUserId: located.authorId,
          targetType: data.targetType,
          targetId: data.targetId,
          reportId: open[0]!.id,
          reason: data.note,
        });
      }
    }

    await recordAudit(tx, {
      actorId: actor.userId,
      action: data.decision === "hide" ? "moderation.hide" : "moderation.keep",
      targetType: data.targetType,
      targetId: data.targetId,
      organizationId: organizationId ?? undefined,
      details: { reports: open.length },
    });

    await notify(
      tx,
      open.map((r) => r.reporterId),
      {
        kind: "moderation.outcome",
        title:
          data.decision === "hide"
            ? "Sua denúncia foi analisada e o conteúdo foi ocultado"
            : "Sua denúncia foi analisada e o conteúdo foi mantido",
        body: "Obrigado por ajudar a manter a comunidade segura.",
        link,
      },
      actor.userId,
    );
    if (data.decision === "hide" && authorId) {
      await notify(tx, [authorId], {
        kind: "moderation.hidden",
        title: "Uma mensagem sua foi ocultada pela moderação",
        body: `Motivo: ${data.note}\n${APPEAL_NOTE}`,
        link,
      });
    }
  });
}

// ---------------------------------------------------------------------------
// Sanções
// ---------------------------------------------------------------------------

/** Histórico válido de medidas de uma pessoa e o próximo degrau sugerido. */
export async function userModerationHistory(db: Db, actor: Actor, userId: string) {
  authorize(actor, "user.warn");
  const now = new Date();
  const rows = await db
    .select({
      kind: moderationActions.kind,
      reason: moderationActions.reason,
      createdAt: moderationActions.createdAt,
      expiresAt: moderationActions.expiresAt,
    })
    .from(moderationActions)
    .where(eq(moderationActions.targetUserId, userId))
    .orderBy(desc(moderationActions.createdAt))
    .limit(100);
  const valid = rows.filter((r) => !r.expiresAt || r.expiresAt > now || r.kind === "suspension");
  const counts = {
    hides: valid.filter((r) => r.kind === "hide").length,
    warnings: valid.filter((r) => r.kind === "warning").length,
    suspensions: valid.filter((r) => r.kind === "suspension").length,
  };
  return { rows, counts, suggested: suggestedSanction(counts) };
}

const sanctionSchema = z.object({
  userId: z.string().uuid(),
  reason: z.string().trim().min(3, "Explique o motivo.").max(1000),
});

async function assertTargetUser(db: Db, actor: Actor, userId: string) {
  if (userId === actor.userId) throw new DomainError("self", "Você não pode aplicar medida a si mesmo.");
  const [p] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, userId));
  if (!p) throw new DomainError("not_found", "Usuário não encontrado.");
}

/** Advertência formal (nível 2), válida por 12 meses. */
export async function warnUser(db: Db, actor: Actor, input: z.input<typeof sanctionSchema>) {
  authorize(actor, "user.warn");
  const data = parseInput(sanctionSchema, input);
  await assertTargetUser(db, actor, data.userId);
  await db.transaction(async (tx) => {
    await tx.insert(moderationActions).values({
      kind: "warning",
      actorId: actor.userId,
      targetUserId: data.userId,
      reason: data.reason,
      expiresAt: addMonths(new Date(), WARNING_VALIDITY_MONTHS),
    });
    await recordAudit(tx, { actorId: actor.userId, action: "user.warn", targetType: "user", targetId: data.userId });
    await notify(tx, [data.userId], {
      kind: "moderation.warning",
      title: "Você recebeu uma advertência da moderação",
      body: `Motivo: ${data.reason}\nA advertência vale por ${WARNING_VALIDITY_MONTHS} meses. ${APPEAL_NOTE}`,
    });
  });
}

/** Suspensão de publicar por 7 dias (nível 3). Só administração Centauri. */
export async function suspendUser(db: Db, actor: Actor, input: z.input<typeof sanctionSchema>) {
  authorize(actor, "user.suspend");
  const data = parseInput(sanctionSchema, input);
  await assertTargetUser(db, actor, data.userId);
  const until = new Date(Date.now() + SUSPENSION_DAYS * 86_400_000);
  await db.transaction(async (tx) => {
    await tx.update(profiles).set({ postingSuspendedUntil: until }).where(eq(profiles.id, data.userId));
    await tx.insert(moderationActions).values({
      kind: "suspension",
      actorId: actor.userId,
      targetUserId: data.userId,
      reason: data.reason,
      expiresAt: until,
    });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "user.suspend",
      targetType: "user",
      targetId: data.userId,
      details: { until: until.toISOString() },
    });
    await notify(tx, [data.userId], {
      kind: "moderation.suspension",
      title: `Sua conta está suspensa de publicar por ${SUSPENSION_DAYS} dias`,
      body: `Motivo: ${data.reason}\nVocê continua podendo ler. ${APPEAL_NOTE}`,
    });
  });
}

/** Proposta de bloqueio (nível 4): a moderação propõe, a administração Centauri decide no painel. */
export async function proposeBlock(db: Db, actor: Actor, input: z.input<typeof sanctionSchema>) {
  authorize(actor, "user.block.propose");
  const data = parseInput(sanctionSchema, input);
  await assertTargetUser(db, actor, data.userId);
  await db.transaction(async (tx) => {
    await tx.insert(moderationActions).values({
      kind: "block_proposal",
      actorId: actor.userId,
      targetUserId: data.userId,
      reason: data.reason,
    });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "user.block.propose",
      targetType: "user",
      targetId: data.userId,
    });
    await notify(
      tx,
      await platformTeamIds(tx, ["centauri_admin", "super_admin"]),
      {
        kind: "moderation.block_proposal",
        title: "Nova proposta de bloqueio de conta",
        body: data.reason,
        link: "/admin/usuarios",
      },
      actor.userId,
    );
  });
}

/** Lista medidas recentes (para a página de moderação da equipe). */
export async function recentModerationActions(db: Db, actor: Actor, limit = 30) {
  authorize(actor, "user.warn");
  return db
    .select({
      id: moderationActions.id,
      kind: moderationActions.kind,
      reason: moderationActions.reason,
      createdAt: moderationActions.createdAt,
      targetUserId: moderationActions.targetUserId,
      targetName: profiles.displayName,
    })
    .from(moderationActions)
    .leftJoin(profiles, eq(profiles.id, moderationActions.targetUserId))
    .orderBy(desc(moderationActions.id))
    .limit(limit);
}
