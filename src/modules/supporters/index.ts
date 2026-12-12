import { randomInt } from "node:crypto";
import { and, asc, desc, eq, gt, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { affiliationHistory, affiliations, authUsers, instagramLinkRequests, plans, profiles } from "@/lib/db/schema";
import { databaseRuleMessage, DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { addMonths } from "@/modules/affiliations";
import { recordAudit } from "@/modules/audit";
import { notify, platformTeamIds } from "@/modules/notifications";
import { authorize, type Actor } from "@/modules/permissions";

/**
 * Membro Apoiador (D-039): vinculação manual da assinatura do Instagram.
 *
 * Não existe API da Meta que informe assinantes. A pessoa informa o @ e manda
 * um código por DM ao perfil do Clube; a administração confere no app e aprova.
 * A aprovação cria uma filiação individual (origem "instagram") de um plano do
 * canal Instagram com direito à área do apoiador. O direito é calculado da
 * filiação (src/modules/affiliations), então suspender ou vencer tira o acesso.
 */

/** Validade de cada aprovação: 1 mês até a revisão + 7 dias de tolerância (D-039). */
export const SUPPORTER_REVIEW_MONTHS = 1;
export const SUPPORTER_GRACE_DAYS = 7;
const DAY = 86_400_000;

export const LINK_REQUEST_STATUS_LABELS = {
  pending: "Em análise",
  approved: "Aprovado",
  rejected: "Recusado",
  cancelled: "Cancelado",
} as const;

export const HISTORY_EVENT_LABELS = {
  created: "Criada",
  approved: "Aprovada",
  renewed: "Renovada",
  suspended: "Suspensa",
  reactivated: "Reativada",
  expired: "Vencida",
  cancelled: "Cancelada",
} as const;

/** Período de uma aprovação ou renovação a partir de `from`. */
export function supporterPeriod(from: Date) {
  const reviewDueAt = addMonths(from, SUPPORTER_REVIEW_MONTHS);
  return { reviewDueAt, endsAt: new Date(reviewDueAt.getTime() + SUPPORTER_GRACE_DAYS * DAY) };
}

// Sem 0/O e 1/I para não confundir quem digita a DM.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newVerificationCode(): string {
  let s = "";
  for (let i = 0; i < 4; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `CENT-${s}`;
}

/** Normaliza o @: tira espaços, "@" inicial e link do perfil; minúsculas. */
export const instagramUsername = z
  .string({ error: "Informe o seu @ do Instagram." })
  .trim()
  .transform((v) =>
    v
      .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
      .replace(/\/.*$/, "")
      .replace(/^@/, "")
      .toLowerCase(),
  )
  .pipe(
    z
      .string()
      .min(1, "Informe o seu @ do Instagram.")
      .max(30, "O @ do Instagram tem no máximo 30 caracteres.")
      .regex(/^[a-z0-9._]+$/, "Use só letras, números, ponto e sublinhado, como no Instagram."),
  );

const requestSchema = z.object({ instagramUsername });
const noteSchema = z.string().trim().max(500, "Use no máximo 500 caracteres.");
const reasonSchema = z.string().trim().min(5, "Explique o motivo.").max(500, "Use no máximo 500 caracteres.");
const idSchema = z.uuid("Registro inválido.");

/** Plano em vigor do canal Instagram com direito à área do apoiador (criado e aprovado em /admin/planos). */
export async function instagramPlan(db: Db) {
  const [p] = await db
    .select()
    .from(plans)
    .where(
      and(
        eq(plans.channel, "instagram"),
        eq(plans.grantsSupporterArea, true),
        eq(plans.status, "active"),
        eq(plans.modality, "individual"),
      ),
    )
    .orderBy(desc(plans.approvedAt))
    .limit(1);
  return p ?? null;
}

async function currentInstagramAffiliation(db: Db, userId: string) {
  const [a] = await db
    .select()
    .from(affiliations)
    .where(and(eq(affiliations.holderUserId, userId), eq(affiliations.source, "instagram")))
    .orderBy(desc(affiliations.createdAt))
    .limit(1);
  return a ?? null;
}

/** O @ já está ligado a outra pessoa com filiação do Instagram em vigor (ativa ou suspensa)? */
async function usernameTakenByOther(db: Db, username: string, userId: string) {
  const rows = await db
    .select({ id: instagramLinkRequests.id })
    .from(instagramLinkRequests)
    .innerJoin(affiliations, eq(affiliations.id, instagramLinkRequests.affiliationId))
    .where(
      and(
        eq(instagramLinkRequests.instagramUsername, username),
        eq(instagramLinkRequests.status, "approved"),
        sql`${instagramLinkRequests.userId} <> ${userId}`,
        inArray(affiliations.status, ["active", "suspended"]),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Membro
// ---------------------------------------------------------------------------

/** Situação da pessoa: último pedido, filiação do Instagram e histórico. */
export async function mySupporterStatus(db: Db, actor: Actor, now = new Date()) {
  if (!actor.userId) return null;
  const [request] = await db
    .select()
    .from(instagramLinkRequests)
    .where(eq(instagramLinkRequests.userId, actor.userId))
    .orderBy(desc(instagramLinkRequests.requestedAt))
    .limit(1);
  const affiliation = await currentInstagramAffiliation(db, actor.userId);
  const history = affiliation
    ? await db
        .select({
          event: affiliationHistory.event,
          occurredAt: affiliationHistory.occurredAt,
          reason: affiliationHistory.reason,
        })
        .from(affiliationHistory)
        .where(eq(affiliationHistory.affiliationId, affiliation.id))
        .orderBy(desc(affiliationHistory.occurredAt))
    : [];
  const active = Boolean(
    affiliation &&
    affiliation.status === "active" &&
    affiliation.startsAt &&
    affiliation.startsAt <= now &&
    affiliation.endsAt &&
    affiliation.endsAt > now,
  );
  return { request: request ?? null, affiliation, history, active };
}

/** Pede a vinculação: registra o @ e devolve o código para mandar por DM ao Clube. */
export async function requestSupporterLink(db: Db, actor: Actor, input: { instagramUsername: string }) {
  authorize(actor, "supporter_link.request");
  const userId = actor.userId!;
  const data = parseInput(requestSchema, input);
  const [pending] = await db
    .select({ id: instagramLinkRequests.id })
    .from(instagramLinkRequests)
    .where(and(eq(instagramLinkRequests.userId, userId), eq(instagramLinkRequests.status, "pending")))
    .limit(1);
  if (pending) throw new DomainError("pending", "Você já tem um pedido em análise.");
  const current = await currentInstagramAffiliation(db, userId);
  if (current && current.status === "active" && current.endsAt && current.endsAt > new Date()) {
    throw new DomainError("active", "Você já é Membro Apoiador. A equipe renova a sua vinculação na revisão.");
  }
  if (current?.status === "suspended") {
    throw new DomainError("suspended", "Sua vinculação está suspensa. Fale com a equipe pela Central de Suporte.");
  }
  if (await usernameTakenByOther(db, data.instagramUsername, userId)) {
    throw new DomainError(
      "taken",
      "Este @ já está vinculado a outra conta. Fale com a equipe pela Central de Suporte.",
    );
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newVerificationCode();
    try {
      const id = await db.transaction(async (tx) => {
        const [r] = await tx
          .insert(instagramLinkRequests)
          .values({ userId, instagramUsername: data.instagramUsername, verificationCode: code })
          .returning({ id: instagramLinkRequests.id });
        await recordAudit(tx, {
          actorId: userId,
          action: "supporter_link.request",
          targetType: "instagram_link_request",
          targetId: r!.id,
        });
        return r!.id;
      });
      await notify(db, await platformTeamIds(db, ["centauri_admin", "super_admin"]), {
        kind: "supporter.request",
        title: "Novo pedido de Membro Apoiador",
        body: `@${data.instagramUsername} pediu a vinculação da assinatura do Instagram.`,
        link: "/admin/apoiadores",
      });
      return { id, code };
    } catch (e) {
      // Código repetido entre pedidos pendentes (raro): tenta outro.
      const msg = String((e as { cause?: { constraint_name?: string } }).cause?.constraint_name ?? "");
      if (msg === "instagram_link_requests_code_pending") continue;
      if (msg === "instagram_link_requests_one_pending")
        throw new DomainError("pending", "Você já tem um pedido em análise.");
      throw e;
    }
  }
  throw new DomainError("retry", "Não foi possível gerar o código. Tente de novo.");
}

/** A própria pessoa cancela o pedido pendente (ex.: digitou o @ errado). */
export async function cancelMySupporterRequest(db: Db, actor: Actor) {
  authorize(actor, "supporter_link.request");
  const updated = await db
    .update(instagramLinkRequests)
    .set({ status: "cancelled" })
    .where(and(eq(instagramLinkRequests.userId, actor.userId!), eq(instagramLinkRequests.status, "pending")))
    .returning({ id: instagramLinkRequests.id });
  if (updated.length === 0) throw new DomainError("state", "Não há pedido em análise.");
  await recordAudit(db, {
    actorId: actor.userId,
    action: "supporter_link.cancel",
    targetType: "instagram_link_request",
    targetId: updated[0]!.id,
  });
}

// ---------------------------------------------------------------------------
// Administração
// ---------------------------------------------------------------------------

/** Pedidos em análise, do mais antigo para o mais novo. */
/** Busca por nome, e-mail ou @ (painel). Escapa curingas do LIKE. */
const searchSchema = z.string().trim().max(100, "Busca muito longa.").default("");
const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function requestSearch(q: string) {
  if (!q) return undefined;
  const p = likePattern(q.replace(/^@/, ""));
  return or(
    ilike(profiles.displayName, p),
    ilike(authUsers.email, p),
    ilike(instagramLinkRequests.instagramUsername, p),
  );
}

export async function listPendingSupporterRequests(db: Db, actor: Actor, search = "") {
  authorize(actor, "supporters.manage");
  const q = parseInput(searchSchema, search);
  return db
    .select({
      id: instagramLinkRequests.id,
      userId: instagramLinkRequests.userId,
      instagramUsername: instagramLinkRequests.instagramUsername,
      verificationCode: instagramLinkRequests.verificationCode,
      requestedAt: instagramLinkRequests.requestedAt,
      displayName: profiles.displayName,
      email: authUsers.email,
    })
    .from(instagramLinkRequests)
    .innerJoin(profiles, eq(profiles.id, instagramLinkRequests.userId))
    .leftJoin(authUsers, eq(authUsers.id, instagramLinkRequests.userId))
    .where(and(eq(instagramLinkRequests.status, "pending"), requestSearch(q)))
    .orderBy(asc(instagramLinkRequests.requestedAt));
}

/** Pedidos recusados (os mais recentes primeiro), com quem recusou e o motivo. */
export async function listRejectedSupporterRequests(db: Db, actor: Actor, search = "") {
  authorize(actor, "supporters.manage");
  const q = parseInput(searchSchema, search);
  const reviewer = alias(profiles, "reviewer");
  return db
    .select({
      id: instagramLinkRequests.id,
      instagramUsername: instagramLinkRequests.instagramUsername,
      requestedAt: instagramLinkRequests.requestedAt,
      reviewedAt: instagramLinkRequests.reviewedAt,
      reviewNote: instagramLinkRequests.reviewNote,
      reviewerName: reviewer.displayName,
      displayName: profiles.displayName,
      email: authUsers.email,
    })
    .from(instagramLinkRequests)
    .innerJoin(profiles, eq(profiles.id, instagramLinkRequests.userId))
    .leftJoin(authUsers, eq(authUsers.id, instagramLinkRequests.userId))
    .leftJoin(reviewer, eq(reviewer.id, instagramLinkRequests.reviewedBy))
    .where(and(eq(instagramLinkRequests.status, "rejected"), requestSearch(q)))
    .orderBy(desc(instagramLinkRequests.reviewedAt))
    .limit(200);
}

export type SupporterFilter = "active" | "review" | "suspended" | "expired";

/**
 * Membros Apoiadores por situação. "review" = ativos com revisão vencida ou em até 7 dias.
 * Traz a última verificação (validatedAt: aprovação ou renovação) e quem aprovou.
 */
export async function listSupporters(
  db: Db,
  actor: Actor,
  filter: SupporterFilter = "active",
  now = new Date(),
  search = "",
) {
  authorize(actor, "supporters.manage");
  const q = parseInput(searchSchema, search);
  const where = {
    active: and(eq(affiliations.status, "active"), gt(affiliations.endsAt, now)),
    review: and(
      eq(affiliations.status, "active"),
      lte(affiliations.reviewDueAt, new Date(now.getTime() + SUPPORTER_GRACE_DAYS * DAY)),
    ),
    suspended: eq(affiliations.status, "suspended"),
    expired: eq(affiliations.status, "expired"),
  }[filter];
  const approver = alias(profiles, "approver");
  const rows = await db
    .select({
      affiliationId: affiliations.id,
      userId: affiliations.holderUserId,
      status: affiliations.status,
      startsAt: affiliations.startsAt,
      reviewDueAt: affiliations.reviewDueAt,
      endsAt: affiliations.endsAt,
      validatedAt: affiliations.validatedAt,
      suspendedAt: affiliations.suspendedAt,
      suspensionReason: affiliations.suspensionReason,
      approverName: approver.displayName,
      displayName: profiles.displayName,
      email: authUsers.email,
      instagramUsername: instagramLinkRequests.instagramUsername,
    })
    .from(affiliations)
    .innerJoin(profiles, eq(profiles.id, affiliations.holderUserId))
    .leftJoin(authUsers, eq(authUsers.id, affiliations.holderUserId))
    .leftJoin(approver, eq(approver.id, affiliations.approvedBy))
    // @ do pedido aprovado que criou a filiação.
    .leftJoin(instagramLinkRequests, eq(instagramLinkRequests.affiliationId, affiliations.id))
    .where(and(eq(affiliations.source, "instagram"), where, requestSearch(q)))
    .orderBy(asc(affiliations.reviewDueAt));
  return rows;
}

/** Números para o painel. */
export async function supporterCounts(db: Db, actor: Actor, now = new Date()) {
  authorize(actor, "supporters.manage");
  const [row] = await db
    .select({
      // Datas passam pelos operadores do Drizzle, que as convertem para o driver (um Date cru no sql`` falha).
      active: sql<number>`count(*) filter (where ${and(eq(affiliations.status, "active"), gt(affiliations.endsAt, now))})`,
      review: sql<number>`count(*) filter (where ${and(
        eq(affiliations.status, "active"),
        lte(affiliations.reviewDueAt, new Date(now.getTime() + SUPPORTER_GRACE_DAYS * DAY)),
      )})`,
      suspended: sql<number>`count(*) filter (where ${affiliations.status} = 'suspended')`,
    })
    .from(affiliations)
    .where(eq(affiliations.source, "instagram"));
  const [pending] = await db
    .select({ n: sql<number>`count(*)` })
    .from(instagramLinkRequests)
    .where(eq(instagramLinkRequests.status, "pending"));
  return {
    active: Number(row?.active ?? 0),
    review: Number(row?.review ?? 0),
    suspended: Number(row?.suspended ?? 0),
    pending: Number(pending?.n ?? 0),
  };
}

/** Linha do tempo de uma filiação, com quem agiu. */
export async function supporterHistory(db: Db, actor: Actor, affiliationId: string) {
  authorize(actor, "supporters.manage");
  const id = parseInput(idSchema, affiliationId);
  return db
    .select({
      event: affiliationHistory.event,
      occurredAt: affiliationHistory.occurredAt,
      reason: affiliationHistory.reason,
      actorName: profiles.displayName,
    })
    .from(affiliationHistory)
    .leftJoin(profiles, eq(profiles.id, affiliationHistory.actorId))
    .where(eq(affiliationHistory.affiliationId, id))
    .orderBy(desc(affiliationHistory.occurredAt));
}

async function loadRequest(db: Db, id: string) {
  const [r] = await db
    .select()
    .from(instagramLinkRequests)
    .where(eq(instagramLinkRequests.id, parseInput(idSchema, id)))
    .limit(1);
  if (!r) throw new DomainError("not_found", "Pedido não encontrado.");
  if (r.status !== "pending") throw new DomainError("state", "Este pedido já foi analisado.");
  return r;
}

async function loadInstagramAffiliation(db: Db, id: string) {
  const [a] = await db
    .select()
    .from(affiliations)
    .where(and(eq(affiliations.id, parseInput(idSchema, id)), eq(affiliations.source, "instagram")))
    .limit(1);
  if (!a) throw new DomainError("not_found", "Membro Apoiador não encontrado.");
  return a;
}

/** Erros de regra do banco (gatilhos e índices únicos) viram mensagem para o painel. */
function translateDbError(e: unknown): never {
  const rule = databaseRuleMessage(e);
  if (rule) throw new DomainError("rule", rule);
  const constraint = String((e as { cause?: { constraint_name?: string } }).cause?.constraint_name ?? "");
  if (constraint === "affiliations_one_instagram_per_user") {
    throw new DomainError("duplicate", "Esta pessoa já tem uma vinculação em vigor. Use Renovar ou Reativar.");
  }
  throw e;
}

/**
 * Aprova o pedido depois de conferir no app do Instagram que o @ é assinante e
 * que o código chegou por DM. Cria a filiação e libera o acesso na hora.
 */
export async function approveSupporterRequest(
  db: Db,
  actor: Actor,
  input: { requestId: string; note?: string },
  now = new Date(),
) {
  authorize(actor, "supporters.manage");
  const req = await loadRequest(db, input.requestId);
  const note = parseInput(noteSchema, input.note ?? "") || null;
  const plan = await instagramPlan(db);
  if (!plan) {
    throw new DomainError(
      "no_plan",
      "Não há plano do Instagram aprovado. Cadastre em Planos (canal Instagram, com área do apoiador) e aprove.",
    );
  }
  if (await usernameTakenByOther(db, req.instagramUsername, req.userId)) {
    throw new DomainError("taken", "Este @ já está vinculado a outra conta com acesso em vigor.");
  }
  const { reviewDueAt, endsAt } = supporterPeriod(now);
  const affiliationId = await db
    .transaction(async (tx) => {
      // Vinculação anterior vencida ou cancelada fica no histórico; a nova é outra filiação.
      const [aff] = await tx
        .insert(affiliations)
        .values({
          planId: plan.id,
          modality: "individual",
          holderUserId: req.userId,
          source: "instagram",
          status: "active",
          startsAt: now,
          reviewDueAt,
          endsAt,
          approvedBy: actor.userId,
          validatedAt: now,
          createdBy: actor.userId,
        })
        .returning({ id: affiliations.id });
      await tx.insert(affiliationHistory).values({
        affiliationId: aff!.id,
        event: "approved",
        actorId: actor.userId,
        reason: note,
        details: { requestId: req.id },
      });
      const done = await tx
        .update(instagramLinkRequests)
        .set({
          status: "approved",
          reviewedBy: actor.userId,
          reviewedAt: now,
          reviewNote: note,
          affiliationId: aff!.id,
        })
        .where(and(eq(instagramLinkRequests.id, req.id), eq(instagramLinkRequests.status, "pending")))
        .returning({ id: instagramLinkRequests.id });
      if (done.length === 0) throw new DomainError("state", "Este pedido já foi analisado.");
      await recordAudit(tx, {
        actorId: actor.userId,
        action: "supporter.approve",
        targetType: "affiliation",
        targetId: aff!.id,
        details: { requestId: req.id, reviewDueAt: reviewDueAt.toISOString() },
      });
      return aff!.id;
    })
    .catch(translateDbError);
  await notify(db, [req.userId], {
    kind: "supporter.approved",
    title: "Você é Membro Apoiador da Comunidade Centauri",
    body: "Sua assinatura foi confirmada. As áreas exclusivas já estão liberadas.",
    link: "/apoiador",
  });
  return affiliationId;
}

/** Recusa o pedido com motivo (a pessoa pode pedir de novo). */
export async function rejectSupporterRequest(db: Db, actor: Actor, input: { requestId: string; note: string }) {
  authorize(actor, "supporters.manage");
  const req = await loadRequest(db, input.requestId);
  const note = parseInput(reasonSchema, input.note);
  await db.transaction(async (tx) => {
    const done = await tx
      .update(instagramLinkRequests)
      .set({ status: "rejected", reviewedBy: actor.userId, reviewedAt: new Date(), reviewNote: note })
      .where(and(eq(instagramLinkRequests.id, req.id), eq(instagramLinkRequests.status, "pending")))
      .returning({ id: instagramLinkRequests.id });
    if (done.length === 0) throw new DomainError("state", "Este pedido já foi analisado.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "supporter.reject",
      targetType: "instagram_link_request",
      targetId: req.id,
    });
  });
  await notify(db, [req.userId], {
    kind: "supporter.rejected",
    title: "Não conseguimos confirmar sua assinatura",
    body: note,
    link: "/apoiador",
  });
}

/** Renova depois de conferir de novo no Instagram: novo período a partir de agora. Vale para ativa ou vencida. */
export async function renewSupporter(
  db: Db,
  actor: Actor,
  input: { affiliationId: string; note?: string },
  now = new Date(),
) {
  authorize(actor, "supporters.manage");
  const aff = await loadInstagramAffiliation(db, input.affiliationId);
  if (aff.status !== "active" && aff.status !== "expired") {
    throw new DomainError("state", "Só é possível renovar vinculação ativa ou vencida. Suspensa: use Reativar.");
  }
  const note = parseInput(noteSchema, input.note ?? "") || null;
  const { reviewDueAt, endsAt } = supporterPeriod(now);
  await db
    .transaction(async (tx) => {
      await tx
        .update(affiliations)
        .set({
          status: "active",
          startsAt: aff.status === "expired" ? now : aff.startsAt,
          reviewDueAt,
          endsAt,
          approvedBy: actor.userId,
          validatedAt: now,
          expiryNotices: [],
        })
        .where(eq(affiliations.id, aff.id));
      await tx
        .insert(affiliationHistory)
        .values({ affiliationId: aff.id, event: "renewed", actorId: actor.userId, reason: note });
      await recordAudit(tx, {
        actorId: actor.userId,
        action: "supporter.renew",
        targetType: "affiliation",
        targetId: aff.id,
        details: { reviewDueAt: reviewDueAt.toISOString() },
      });
    })
    .catch(translateDbError);
  if (aff.status === "expired") {
    await notify(db, [aff.holderUserId], {
      kind: "supporter.renewed",
      title: "Seu acesso de Membro Apoiador foi renovado",
      link: "/apoiador",
    });
  }
}

/** Suspende na hora (ex.: cancelamento no Instagram). */
export async function suspendSupporter(db: Db, actor: Actor, input: { affiliationId: string; reason: string }) {
  authorize(actor, "supporters.manage");
  const aff = await loadInstagramAffiliation(db, input.affiliationId);
  if (aff.status !== "active") throw new DomainError("state", "Só é possível suspender vinculação ativa.");
  const reason = parseInput(reasonSchema, input.reason);
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(affiliations)
      .set({ status: "suspended", suspendedAt: now, suspendedBy: actor.userId, suspensionReason: reason })
      .where(eq(affiliations.id, aff.id));
    await tx
      .insert(affiliationHistory)
      .values({ affiliationId: aff.id, event: "suspended", actorId: actor.userId, reason });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "supporter.suspend",
      targetType: "affiliation",
      targetId: aff.id,
    });
  });
  await notify(db, [aff.holderUserId], {
    kind: "supporter.suspended",
    title: "Seu acesso de Membro Apoiador foi suspenso",
    body: reason,
    link: "/apoiador",
  });
}

/** Tira a suspensão. Se o período já passou, a vinculação fica vencida (use Renovar). */
export async function reactivateSupporter(db: Db, actor: Actor, input: { affiliationId: string; note?: string }) {
  authorize(actor, "supporters.manage");
  const aff = await loadInstagramAffiliation(db, input.affiliationId);
  if (aff.status !== "suspended") throw new DomainError("state", "Esta vinculação não está suspensa.");
  const note = parseInput(noteSchema, input.note ?? "") || null;
  const now = new Date();
  const stillValid = Boolean(aff.endsAt && aff.endsAt > now);
  await db
    .transaction(async (tx) => {
      await tx
        .update(affiliations)
        .set({
          status: stillValid ? "active" : "expired",
          suspendedAt: null,
          suspendedBy: null,
          suspensionReason: null,
        })
        .where(eq(affiliations.id, aff.id));
      await tx
        .insert(affiliationHistory)
        .values({ affiliationId: aff.id, event: "reactivated", actorId: actor.userId, reason: note });
      await recordAudit(tx, {
        actorId: actor.userId,
        action: "supporter.reactivate",
        targetType: "affiliation",
        targetId: aff.id,
        details: { expired: !stillValid },
      });
    })
    .catch(translateDbError);
  if (stillValid) {
    await notify(db, [aff.holderUserId], {
      kind: "supporter.reactivated",
      title: "Seu acesso de Membro Apoiador foi reativado",
      link: "/apoiador",
    });
  }
  return { expired: !stillValid };
}

/** @ informado no cadastro pela entrada do apoiador (só para preencher o pedido). */
export async function signupInstagramHandle(db: Db, actor: Actor): Promise<string | null> {
  if (!actor.userId) return null;
  const [u] = await db
    .select({ meta: authUsers.rawUserMetaData })
    .from(authUsers)
    .where(eq(authUsers.id, actor.userId))
    .limit(1);
  const raw = (u?.meta as { instagram_username?: unknown } | null)?.instagram_username;
  const parsed = instagramUsername.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
