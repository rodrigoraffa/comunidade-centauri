import { and, asc, desc, eq, gt, inArray, isNotNull, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { PaymentEvent, PaymentMethod, PaymentProvider } from "@/adapters/payments";
import type { Db } from "@/lib/db";
import {
  affiliationHistory,
  affiliations,
  memberships,
  offerings,
  organizations,
  paymentEvents,
  payments,
  plans,
  profiles,
  registrations,
  type AFFILIATION_MODALITIES,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { notify, platformTeamIds } from "@/modules/notifications";
import {
  authorize,
  can,
  type Actor,
  type OrganizationRef,
  type OrganizationType,
  type Resource,
} from "@/modules/permissions";

export type Modality = (typeof AFFILIATION_MODALITIES)[number];

// ---------------------------------------------------------------------------
// Rótulos
// ---------------------------------------------------------------------------

export const MODALITY_LABELS: Record<Modality, string> = {
  individual: "Filiação individual",
  institutional: "Filiação institucional (escolas)",
  group: "Filiação de grupo independente",
};

export const PLAN_STATUS_LABELS = {
  draft: "Rascunho",
  pending_approval: "Aguardando aprovação",
  active: "À venda",
  retired: "Encerrado",
} as const;

export const AFFILIATION_STATUS_LABELS = {
  pending_payment: "Aguardando pagamento",
  active: "Ativa",
  expired: "Vencida",
  cancelled: "Cancelada",
  suspended: "Suspensa",
} as const;

export const PAYMENT_STATUS_LABELS = {
  pending: "Pendente",
  paid: "Pago",
  overdue: "Vencido",
  failed: "Recusado",
  cancelled: "Cancelado",
  refunded: "Reembolsado",
} as const;

export const METHOD_LABELS: Record<PaymentMethod, string> = { pix: "PIX", card: "Cartão de crédito", boleto: "Boleto" };

export const formatBRL = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Avisos de vencimento: dias antes do fim. */
export const EXPIRY_NOTICE_DAYS = [30, 7, 1] as const;
/** Membro Apoiador do Instagram (D-039): aviso na data de revisão (7 dias antes do fim) e na véspera. */
export const INSTAGRAM_NOTICE_DAYS = [7, 1] as const;
/** Renovação automática: cobrança criada estes dias antes do vencimento. */
export const AUTO_RENEW_DAYS = 7;

const DAY = 86_400_000;

export function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
// Direitos (usados ao montar o Actor e as referências de organização)
// ---------------------------------------------------------------------------

export interface AffiliationFlags {
  active: boolean;
  exclusiveMaterials: boolean;
  privateForums: boolean;
}

const NO_FLAGS: AffiliationFlags = { active: false, exclusiveMaterials: false, privateForums: false };

/** Filiações ativas (e dentro da validade) das organizações indicadas. */
export async function organizationAffiliationFlags(db: Db, orgIds: string[], now = new Date()) {
  const result = new Map<string, AffiliationFlags>();
  if (orgIds.length === 0) return result;
  const rows = await db
    .select({
      orgId: affiliations.holderOrganizationId,
      exclusive: plans.grantsExclusiveMaterials,
      forums: plans.grantsPrivateForums,
    })
    .from(affiliations)
    .innerJoin(plans, eq(plans.id, affiliations.planId))
    .where(
      and(
        inArray(affiliations.holderOrganizationId, orgIds),
        eq(affiliations.status, "active"),
        lt(affiliations.startsAt, now),
        gt(affiliations.endsAt, now),
      ),
    );
  for (const r of rows) {
    const cur = result.get(r.orgId!) ?? { ...NO_FLAGS };
    result.set(r.orgId!, {
      active: true,
      exclusiveMaterials: cur.exclusiveMaterials || r.exclusive,
      privateForums: cur.privateForums || r.forums,
    });
  }
  return result;
}

/** Junta os direitos de uma organização e das que estão acima dela (o clube herda da escola). */
export function mergeFlags(flags: Map<string, AffiliationFlags>, ids: readonly string[]): AffiliationFlags {
  return ids.reduce<AffiliationFlags>((acc, id) => {
    const f = flags.get(id);
    if (!f) return acc;
    return {
      active: acc.active || f.active,
      exclusiveMaterials: acc.exclusiveMaterials || f.exclusiveMaterials,
      privateForums: acc.privateForums || f.privateForums,
    };
  }, NO_FLAGS);
}

/**
 * Direitos de uma pessoa: filiação individual ou de organização da qual participa (ativa).
 * `supporter` (Membro Apoiador, D-039) vem só de filiação individual ativa, dentro da
 * validade, de plano com direito à área do apoiador. Suspensa ou vencida não conta.
 */
export async function userEntitlements(
  db: Db,
  userId: string,
  activeOrgChains: readonly (readonly string[])[],
  now = new Date(),
): Promise<{ exclusiveMaterials: boolean; supporter: boolean }> {
  const individual = await db
    .select({ exclusive: plans.grantsExclusiveMaterials, supporter: plans.grantsSupporterArea })
    .from(affiliations)
    .innerJoin(plans, eq(plans.id, affiliations.planId))
    .where(
      and(
        eq(affiliations.holderUserId, userId),
        eq(affiliations.status, "active"),
        or(eq(plans.grantsExclusiveMaterials, true), eq(plans.grantsSupporterArea, true)),
        lt(affiliations.startsAt, now),
        gt(affiliations.endsAt, now),
      ),
    );
  const supporter = individual.some((r) => r.supporter);
  if (individual.some((r) => r.exclusive)) return { exclusiveMaterials: true, supporter };
  const allIds = [...new Set(activeOrgChains.flat())];
  const flags = await organizationAffiliationFlags(db, allIds, now);
  return {
    exclusiveMaterials: activeOrgChains.some((chain) => mergeFlags(flags, chain).exclusiveMaterials),
    supporter,
  };
}

// ---------------------------------------------------------------------------
// Planos
// ---------------------------------------------------------------------------

const planFields = z.object({
  modality: z.enum(["individual", "institutional", "group"], { error: "Escolha a modalidade." }),
  name: z.string().trim().min(3, "Nome muito curto.").max(80, "Use no máximo 80 caracteres."),
  description: z.string().trim().max(2000, "Use no máximo 2.000 caracteres.").default(""),
  benefits: z
    .string()
    .default("")
    .transform((v) =>
      v
        .split("\n")
        .map((b) => b.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().max(200, "Cada benefício com até 200 caracteres.")).max(20, "Até 20 benefícios.")),
  price: z
    .string()
    .trim()
    .regex(/^\d{1,7}([.,]\d{1,2})?$/, "Informe o valor em reais, ex.: 120,00.")
    .transform((v) => Math.round(Number(v.replace(",", ".")) * 100)),
  durationMonths: z.coerce.number().int().min(1, "Mínimo 1 mês.").max(36, "Máximo 36 meses."),
  grantsExclusiveMaterials: z.boolean().default(false),
  grantsPrivateForums: z.boolean().default(false),
  // Membro Apoiador (D-039): plano do canal Instagram é individual, sem preço no site.
  channel: z.enum(["internal", "instagram"]).default("internal"),
  grantsSupporterArea: z.boolean().default(false),
});
const planFieldsChecked = planFields.superRefine((v, ctx) => {
  if (v.channel === "instagram" && v.modality !== "individual")
    ctx.addIssue({ code: "custom", path: ["modality"], message: "Plano do Instagram é individual." });
  if (v.channel === "instagram" && v.price !== 0)
    ctx.addIssue({ code: "custom", path: ["price"], message: "Plano do Instagram tem preço 0 aqui: a cobrança é lá." });
});
export type PlanInput = z.input<typeof planFields>;

/** Planos à venda no site. Planos do canal Instagram são vendidos lá (D-039) e não aparecem aqui. */
export async function listActivePlans(db: Db) {
  return db
    .select()
    .from(plans)
    .where(and(eq(plans.status, "active"), eq(plans.channel, "internal")))
    .orderBy(asc(plans.modality), asc(plans.priceCents));
}

export async function listPlansForAdmin(db: Db, actor: Actor) {
  authorize(actor, "plans.manage");
  return db.select().from(plans).orderBy(asc(plans.modality), desc(plans.createdAt));
}

export async function getPlan(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [p] = await db.select().from(plans).where(eq(plans.id, id)).limit(1);
  return p ?? null;
}

async function requirePlan(db: Db, id: string) {
  const p = await getPlan(db, id);
  if (!p) throw new DomainError("not_found", "Plano não encontrado.");
  return p;
}

/** Cria plano em rascunho. Preços só valem depois da aprovação do superadministrador. */
export async function createPlan(db: Db, actor: Actor, input: PlanInput) {
  authorize(actor, "plans.manage");
  const data = parseInput(planFieldsChecked, input);
  return db.transaction(async (tx) => {
    const [p] = await tx
      .insert(plans)
      .values({ ...data, priceCents: data.price, createdBy: actor.userId })
      .returning({ id: plans.id });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "plan.create",
      targetType: "plan",
      targetId: p!.id,
      details: { name: data.name, modality: data.modality, priceCents: data.price, months: data.durationMonths },
    });
    return p!.id;
  });
}

export async function updatePlan(db: Db, actor: Actor, id: string, input: PlanInput) {
  authorize(actor, "plans.manage");
  const p = await requirePlan(db, id);
  if (p.status !== "draft") throw new DomainError("locked", "Só planos em rascunho podem ser alterados.");
  const data = parseInput(planFieldsChecked, input);
  await db.transaction(async (tx) => {
    await tx
      .update(plans)
      .set({ ...data, priceCents: data.price })
      .where(eq(plans.id, id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "plan.update",
      targetType: "plan",
      targetId: id,
      details: { priceCents: data.price, months: data.durationMonths },
    });
  });
}

/** Envia para aprovação (administração Centauri) ou aprova direto (superadministrador). */
export async function submitPlan(db: Db, actor: Actor, id: string) {
  authorize(actor, "plans.manage");
  const p = await requirePlan(db, id);
  if (p.status !== "draft") throw new DomainError("state", "O plano não está em rascunho.");
  await db.transaction(async (tx) => {
    await tx.update(plans).set({ status: "pending_approval", submittedBy: actor.userId }).where(eq(plans.id, id));
    await recordAudit(tx, { actorId: actor.userId, action: "plan.submit", targetType: "plan", targetId: id });
    await notify(
      tx,
      await platformTeamIds(tx, ["super_admin"]),
      { kind: "plan.submitted", title: `Plano para aprovação: ${p.name}`, link: "/admin/planos" },
      actor.userId,
    );
  });
}

/** Superadministrador aprova (põe à venda) ou devolve para rascunho. */
export async function reviewPlan(db: Db, actor: Actor, id: string, approve: boolean) {
  authorize(actor, "plans.approve");
  const p = await requirePlan(db, id);
  if (p.status !== "pending_approval") throw new DomainError("state", "O plano não está aguardando aprovação.");
  await db.transaction(async (tx) => {
    await tx
      .update(plans)
      .set(
        approve
          ? { status: "active", approvedBy: actor.userId, approvedAt: new Date() }
          : { status: "draft", submittedBy: null },
      )
      .where(eq(plans.id, id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: approve ? "plan.approve" : "plan.return",
      targetType: "plan",
      targetId: id,
      sensitivity: "partial",
      details: { name: p.name, priceCents: p.priceCents, months: p.durationMonths },
    });
  });
}

/** Encerra a venda do plano (filiações em vigor continuam até vencer). */
export async function retirePlan(db: Db, actor: Actor, id: string) {
  authorize(actor, "plans.approve");
  const p = await requirePlan(db, id);
  if (p.status !== "active") throw new DomainError("state", "Só planos à venda podem ser encerrados.");
  await db.transaction(async (tx) => {
    await tx.update(plans).set({ status: "retired" }).where(eq(plans.id, id));
    await recordAudit(tx, { actorId: actor.userId, action: "plan.retire", targetType: "plan", targetId: id });
  });
}

/** Rascunho pode ser apagado (nunca foi vendido). */
export async function deleteDraftPlan(db: Db, actor: Actor, id: string) {
  authorize(actor, "plans.manage");
  const p = await requirePlan(db, id);
  if (p.status !== "draft") throw new DomainError("state", "Só rascunhos podem ser apagados.");
  await db.transaction(async (tx) => {
    await tx.delete(plans).where(eq(plans.id, id));
    await recordAudit(tx, { actorId: actor.userId, action: "plan.delete", targetType: "plan", targetId: id });
  });
}

// ---------------------------------------------------------------------------
// Titulares
// ---------------------------------------------------------------------------

export type Holder =
  | { kind: "user"; userId: string; name: string }
  | { kind: "organization"; organizationId: string; name: string; ref: OrganizationRef };

const MODALITY_BY_ORG_TYPE = { school: "institutional", independent_group: "group" } as const;

async function orgHolder(db: Db, organizationId: string): Promise<Holder & { kind: "organization" }> {
  if (!z.uuid().safeParse(organizationId).success) throw new DomainError("not_found", "Organização não encontrada.");
  const [o] = await db
    .select({ id: organizations.id, type: organizations.type, name: organizations.name, status: organizations.status })
    .from(organizations)
    .where(and(eq(organizations.id, organizationId), sql`${organizations.deletedAt} is null`))
    .limit(1);
  if (!o) throw new DomainError("not_found", "Organização não encontrada.");
  if (o.status !== "active") throw new DomainError("not_active", "A organização ainda não foi aprovada.");
  return {
    kind: "organization",
    organizationId: o.id,
    name: o.name,
    // Escolas e grupos independentes ficam no topo: sem organizações acima.
    ref: { id: o.id, type: o.type, ancestorIds: [] },
  };
}

async function userName(db: Db, userId: string) {
  const [p] = await db.select({ name: profiles.displayName }).from(profiles).where(eq(profiles.id, userId)).limit(1);
  return p?.name ?? "Pessoa";
}

const holderResource = (h: Holder): Resource => ({
  kind: "affiliation",
  holder: h.kind === "user" ? { kind: "user", userId: h.userId } : { kind: "organization", organization: h.ref },
});

/** Recurso de permissão a partir das colunas do titular. */
function affiliationResource(
  holderUserId: string | null,
  holderOrganizationId: string | null,
  orgType: OrganizationType | null,
): Resource {
  return holderUserId
    ? { kind: "affiliation", holder: { kind: "user", userId: holderUserId } }
    : {
        kind: "affiliation",
        holder: {
          kind: "organization",
          organization: { id: holderOrganizationId!, type: orgType ?? "school", ancestorIds: [] },
        },
      };
}

const holderWhere = (h: Holder) =>
  h.kind === "user" ? eq(affiliations.holderUserId, h.userId) : eq(affiliations.holderOrganizationId, h.organizationId);

/** Para onde a pessoa pode contratar: ela mesma e as organizações que administra (escola ou grupo). */
export async function purchaseOptions(db: Db, actor: Actor) {
  if (!actor.userId) return [];
  const options: { holder: string; label: string; modality: Modality }[] = [
    { holder: "self", label: "Para mim (individual)", modality: "individual" },
  ];
  const adminOrgIds = actor.memberships
    .filter((m) => m.status === "active" && (m.role === "institutional_admin" || m.role === "group_admin"))
    .map((m) => m.organizationId);
  if (adminOrgIds.length > 0) {
    const orgs = await db
      .select({ id: organizations.id, type: organizations.type, name: organizations.name })
      .from(organizations)
      .where(and(inArray(organizations.id, adminOrgIds), eq(organizations.status, "active")))
      .orderBy(asc(organizations.name));
    for (const o of orgs) {
      const modality = MODALITY_BY_ORG_TYPE[o.type as keyof typeof MODALITY_BY_ORG_TYPE];
      if (!modality) continue;
      const ref = { id: o.id, type: o.type, ancestorIds: [] };
      if (
        !can(actor, "affiliation.purchase", {
          kind: "affiliation",
          holder: { kind: "organization", organization: ref },
        })
      )
        continue;
      options.push({ holder: o.id, label: o.name, modality });
    }
  }
  return options;
}

// ---------------------------------------------------------------------------
// Contratação e pagamento
// ---------------------------------------------------------------------------

const purchaseSchema = z.object({
  planId: z.uuid("Plano inválido."),
  holder: z.union([z.literal("self"), z.uuid("Titular inválido.")]),
  method: z.enum(["pix", "card", "boleto"], { error: "Escolha a forma de pagamento." }),
  autoRenew: z.boolean().default(false),
});
export type PurchaseInput = z.input<typeof purchaseSchema>;

/** Data de término da filiação vigente do titular (para a renovação começar depois dela). */
async function currentEnd(db: Db, h: Holder, modality: Modality, now: Date) {
  const [row] = await db
    .select({ id: affiliations.id, endsAt: affiliations.endsAt })
    .from(affiliations)
    .where(
      and(
        holderWhere(h),
        eq(affiliations.modality, modality),
        eq(affiliations.status, "active"),
        gt(affiliations.endsAt, now),
      ),
    )
    .orderBy(desc(affiliations.endsAt))
    .limit(1);
  return row ?? null;
}

/**
 * Contrata ou renova uma filiação: cria o período "aguardando pagamento" e a
 * cobrança no provedor. A filiação só fica ativa quando o pagamento é confirmado.
 */
export async function purchase(
  db: Db,
  provider: PaymentProvider | null,
  actor: Actor,
  input: PurchaseInput,
  customer: { email: string },
  opts: { renewalOf?: string; now?: Date } = {},
) {
  if (!provider) throw new DomainError("disabled", "A contratação ainda não está disponível.");
  const data = parseInput(purchaseSchema, input);
  const now = opts.now ?? new Date();
  const plan = await requirePlan(db, data.planId);
  if (plan.status !== "active") throw new DomainError("not_for_sale", "Este plano não está à venda.");
  if (plan.channel !== "internal")
    throw new DomainError("not_for_sale", "Este plano é assinado pelo Instagram, não pelo site.");
  if (!provider.methods.includes(data.method)) throw new DomainError("method", "Forma de pagamento indisponível.");
  if (data.autoRenew && data.method !== "card")
    throw new DomainError("auto_renew", "A renovação automática só funciona com cartão de crédito.");
  if (!actor.userId) throw new DomainError("auth", "Entre na sua conta para contratar.");

  const holder: Holder =
    data.holder === "self"
      ? { kind: "user", userId: actor.userId, name: await userName(db, actor.userId) }
      : await orgHolder(db, data.holder);
  const expected: Modality =
    holder.kind === "user"
      ? "individual"
      : (MODALITY_BY_ORG_TYPE[holder.ref.type as keyof typeof MODALITY_BY_ORG_TYPE] ?? "individual");
  if (holder.kind === "organization" && !(holder.ref.type in MODALITY_BY_ORG_TYPE))
    throw new DomainError("holder", "Só escolas e grupos independentes podem ter filiação própria.");
  if (plan.modality !== expected)
    throw new DomainError("modality", `Este plano é de ${MODALITY_LABELS[plan.modality].toLowerCase()}.`);
  authorize(actor, "affiliation.purchase", holderResource(holder));

  const current = await currentEnd(db, holder, plan.modality, now);
  const dueDate = isoDate(new Date(now.getTime() + (data.method === "card" ? 0 : 3 * DAY)));

  const created = await db.transaction(async (tx) => {
    // Cobranças anteriores ainda abertas para o mesmo titular são canceladas: vale a última.
    const open = await tx
      .select({ id: affiliations.id })
      .from(affiliations)
      .where(and(holderWhere(holder), eq(affiliations.status, "pending_payment")));
    if (open.length > 0) {
      const ids = open.map((o) => o.id);
      await tx
        .update(payments)
        .set({ status: "cancelled" })
        .where(and(inArray(payments.affiliationId, ids), inArray(payments.status, ["pending", "overdue"])));
      await tx
        .update(affiliations)
        .set({ status: "cancelled", cancelledAt: now, cancelReason: "Substituída por nova contratação" })
        .where(inArray(affiliations.id, ids));
    }
    const [aff] = await tx
      .insert(affiliations)
      .values({
        planId: plan.id,
        modality: plan.modality,
        holderUserId: holder.kind === "user" ? holder.userId : null,
        holderOrganizationId: holder.kind === "organization" ? holder.organizationId : null,
        autoRenew: data.autoRenew,
        renewalOf: opts.renewalOf ?? current?.id ?? null,
        createdBy: actor.userId,
      })
      .returning({ id: affiliations.id });
    const [pay] = await tx
      .insert(payments)
      .values({
        affiliationId: aff!.id,
        amountCents: plan.priceCents,
        method: data.method,
        provider: provider.id,
        dueDate,
        createdBy: actor.userId,
      })
      .returning({ id: payments.id });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: current ? "affiliation.renew" : "affiliation.purchase",
      targetType: "affiliation",
      targetId: aff!.id,
      organizationId: holder.kind === "organization" ? holder.organizationId : undefined,
      details: { planId: plan.id, priceCents: plan.priceCents, method: data.method, provider: provider.id },
    });
    return { affiliationId: aff!.id, paymentId: pay!.id };
  });

  try {
    const charge = await provider.createCharge({
      paymentId: created.paymentId,
      amountCents: plan.priceCents,
      method: data.method,
      description: `${plan.name} — ${holder.name}`,
      dueDate,
      customer: { name: holder.name, email: customer.email },
    });
    await db
      .update(payments)
      .set({
        providerRef: charge.providerRef,
        pixCode: charge.pixCode ?? null,
        checkoutUrl: charge.checkoutUrl ?? null,
      })
      .where(eq(payments.id, created.paymentId));
  } catch (e) {
    await db.update(payments).set({ status: "failed" }).where(eq(payments.id, created.paymentId));
    console.error("Falha ao criar cobrança", e);
    throw new DomainError("provider", "Não foi possível gerar a cobrança. Tente de novo em alguns minutos.");
  }
  return created;
}

async function holderNotifyIds(db: Db, a: { holderUserId: string | null; holderOrganizationId: string | null }) {
  if (a.holderUserId) return [a.holderUserId];
  const rows = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.organizationId, a.holderOrganizationId!),
        eq(memberships.status, "active"),
        inArray(memberships.role, ["institutional_admin", "group_admin"]),
      ),
    );
  return rows.map((r) => r.userId);
}

async function nextReceiptNumber(db: Db, now: Date) {
  const [{ seq }] = (await db.execute<{ seq: string }>(
    sql`select nextval('public.payment_receipt_seq')::text as seq`,
  )) as unknown as [{ seq: string }];
  return `CC-${now.getUTCFullYear()}-${seq.padStart(6, "0")}`;
}

/** Pagamento de inscrição em curso ou evento: confirmado, a inscrição vale. */
async function applyRegistrationEvent(
  tx: Db,
  providerId: string,
  event: PaymentEvent,
  pay: typeof payments.$inferSelect,
  now: Date,
) {
  const [reg] = await tx
    .select({
      id: registrations.id,
      userId: registrations.userId,
      status: registrations.status,
      title: offerings.title,
      slug: offerings.slug,
    })
    .from(registrations)
    .innerJoin(offerings, eq(offerings.id, registrations.offeringId))
    .where(eq(registrations.id, pay.registrationId!))
    .limit(1);
  if (!reg) return { applied: false };
  if (event.status === "paid") {
    const receiptNumber = await nextReceiptNumber(tx, now);
    await tx.update(payments).set({ status: "paid", paidAt: now, receiptNumber }).where(eq(payments.id, pay.id));
    // Inscrição cancelada antes da confirmação volta a valer: o pagamento chegou.
    await tx
      .update(registrations)
      .set({ status: "confirmed", confirmedAt: now, cancelledAt: null, cancelReason: null })
      .where(eq(registrations.id, reg.id));
    await recordAudit(tx, {
      actorId: null,
      action: "payment.confirmed",
      targetType: "payment",
      targetId: pay.id,
      details: {
        provider: providerId,
        eventId: event.eventId,
        amountCents: pay.amountCents,
        receiptNumber,
        registrationId: reg.id,
      },
    });
    await notify(tx, [reg.userId], {
      kind: "registration.confirmed",
      title: `Inscrição confirmada: ${reg.title}`,
      body: `Comprovante ${receiptNumber}.`,
      link: `/cursos/${reg.slug}`,
    });
    return { applied: true, status: "paid" as const };
  }
  if (event.status === "failed" || event.status === "overdue" || event.status === "cancelled") {
    await tx.update(payments).set({ status: event.status }).where(eq(payments.id, pay.id));
    await recordAudit(tx, {
      actorId: null,
      action: `payment.${event.status}`,
      targetType: "payment",
      targetId: pay.id,
      details: { provider: providerId, eventId: event.eventId, registrationId: reg.id },
    });
    if (event.status === "failed") {
      await notify(tx, [reg.userId], {
        kind: "payment.failed",
        title: "Pagamento da inscrição não aprovado",
        body: "Você pode tentar de novo com outra forma de pagamento.",
        link: `/cursos/${reg.slug}`,
      });
    }
    return { applied: true, status: event.status };
  }
  return { applied: false };
}

/**
 * Aplica um evento do provedor (webhook ou simulador). Idempotente: o mesmo
 * evento não é aplicado duas vezes e pagamento confirmado não volta atrás.
 */
export async function applyPaymentEvent(db: Db, providerId: string, event: PaymentEvent, now = new Date()) {
  return db.transaction(async (tx) => {
    const [pay] = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.provider, providerId), eq(payments.providerRef, event.providerRef)))
      .for("update")
      .limit(1);
    const inserted = await tx
      .insert(paymentEvents)
      .values({
        provider: providerId,
        eventId: event.eventId,
        paymentId: pay?.id ?? null,
        status: event.status,
        payload: (event.raw ?? {}) as object,
      })
      .onConflictDoNothing()
      .returning({ id: paymentEvents.id });
    if (inserted.length === 0 || !pay) return { applied: false };
    if (pay.status === "paid" || pay.status === "refunded" || pay.status === "cancelled") return { applied: false };

    if (pay.registrationId) return applyRegistrationEvent(tx, providerId, event, pay, now);

    const [aff] = await tx.select().from(affiliations).where(eq(affiliations.id, pay.affiliationId!)).limit(1);
    if (!aff) return { applied: false };

    if (event.status === "paid") {
      const [plan] = await tx.select().from(plans).where(eq(plans.id, aff.planId)).limit(1);
      const holder: Holder = aff.holderUserId
        ? { kind: "user", userId: aff.holderUserId, name: "" }
        : {
            kind: "organization",
            organizationId: aff.holderOrganizationId!,
            name: "",
            ref: { id: aff.holderOrganizationId!, type: "school", ancestorIds: [] },
          };
      const current = await currentEnd(tx, holder, aff.modality, now);
      const startsAt = current && current.id !== aff.id && current.endsAt! > now ? current.endsAt! : now;
      const endsAt = addMonths(startsAt, plan!.durationMonths);
      const receiptNumber = await nextReceiptNumber(tx, now);
      await tx.update(payments).set({ status: "paid", paidAt: now, receiptNumber }).where(eq(payments.id, pay.id));
      await tx
        .update(affiliations)
        .set({ status: "active", startsAt, endsAt, cancelledAt: null, cancelReason: null })
        .where(eq(affiliations.id, aff.id));
      // Renovação automática passa para o novo período.
      if (aff.renewalOf)
        await tx.update(affiliations).set({ autoRenew: false }).where(eq(affiliations.id, aff.renewalOf));
      await recordAudit(tx, {
        actorId: null,
        action: "payment.confirmed",
        targetType: "payment",
        targetId: pay.id,
        organizationId: aff.holderOrganizationId ?? undefined,
        details: { provider: providerId, eventId: event.eventId, amountCents: pay.amountCents, receiptNumber },
      });
      await notify(tx, await holderNotifyIds(tx, aff), {
        kind: "affiliation.active",
        title: "Pagamento confirmado: filiação ativa",
        body: `Válida até ${endsAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Comprovante ${receiptNumber}.`,
        link: "/conta/filiacoes",
      });
      return { applied: true, status: "paid" as const };
    }

    if (event.status === "failed" || event.status === "overdue" || event.status === "cancelled") {
      await tx.update(payments).set({ status: event.status }).where(eq(payments.id, pay.id));
      await recordAudit(tx, {
        actorId: null,
        action: `payment.${event.status}`,
        targetType: "payment",
        targetId: pay.id,
        organizationId: aff.holderOrganizationId ?? undefined,
        details: { provider: providerId, eventId: event.eventId },
      });
      if (event.status === "failed") {
        await notify(tx, await holderNotifyIds(tx, aff), {
          kind: "payment.failed",
          title: "Pagamento não aprovado",
          body: "Você pode tentar de novo com outra forma de pagamento.",
          link: `/filiacao/pagamento/${pay.id}`,
        });
      }
      return { applied: true, status: event.status };
    }
    return { applied: false };
  });
}

async function loadPaymentWithHolder(db: Db, paymentId: string) {
  if (!z.uuid().safeParse(paymentId).success) throw new DomainError("not_found", "Pagamento não encontrado.");
  const [row] = await db
    .select({
      payment: payments,
      affiliation: affiliations,
      plan: plans,
      registration: registrations,
      offering: { id: offerings.id, title: offerings.title, slug: offerings.slug, kind: offerings.kind },
      orgName: organizations.name,
      orgType: organizations.type,
      userName: profiles.displayName,
    })
    .from(payments)
    .leftJoin(affiliations, eq(affiliations.id, payments.affiliationId))
    .leftJoin(plans, eq(plans.id, affiliations.planId))
    .leftJoin(registrations, eq(registrations.id, payments.registrationId))
    .leftJoin(offerings, eq(offerings.id, registrations.offeringId))
    .leftJoin(organizations, eq(organizations.id, affiliations.holderOrganizationId))
    .leftJoin(profiles, eq(profiles.id, sql`coalesce(${affiliations.holderUserId}, ${registrations.userId})`))
    .where(eq(payments.id, paymentId))
    .limit(1);
  if (!row) throw new DomainError("not_found", "Pagamento não encontrado.");
  return row;
}

type PaymentRow = Awaited<ReturnType<typeof loadPaymentWithHolder>>;

// Inscrição em curso: "própria filiação e pagamentos" da matriz vale para quem se inscreveu.
const resourceOf = (r: PaymentRow) =>
  r.registration
    ? affiliationResource(r.registration.userId, null, null)
    : affiliationResource(r.affiliation!.holderUserId, r.affiliation!.holderOrganizationId, r.orgType);

/** Pagamento com titular, visível para quem pode ver a filiação. */
export async function getPayment(db: Db, actor: Actor, paymentId: string) {
  const row = await loadPaymentWithHolder(db, paymentId);
  authorize(actor, "affiliation.view", resourceOf(row));
  return {
    ...row,
    holderName: row.orgName ?? row.userName ?? "—",
    canPay: can(actor, "affiliation.purchase", resourceOf(row)),
  };
}

/** Simulador: confirma ou recusa o pagamento (só com PAYMENTS_PROVIDER=simulated). */
export async function simulatePayment(
  db: Db,
  provider: PaymentProvider | null,
  actor: Actor,
  paymentId: string,
  outcome: "paid" | "failed",
) {
  if (!provider || provider.id !== "simulated" || !provider.sandbox)
    throw new DomainError("disabled", "O simulador de pagamentos não está ligado.");
  const row = await loadPaymentWithHolder(db, paymentId);
  authorize(actor, "affiliation.purchase", resourceOf(row));
  if (!row.payment.providerRef) throw new DomainError("state", "Cobrança incompleta.");
  const event = await provider.parseWebhook(
    new Headers(),
    JSON.stringify({ providerRef: row.payment.providerRef, status: outcome }),
  );
  if (!event) throw new DomainError("state", "Evento inválido.");
  return applyPaymentEvent(db, provider.id, event);
}

/** Reembolso (superadministrador): devolve no provedor e cancela a filiação. */
export async function refundPayment(
  db: Db,
  provider: PaymentProvider | null,
  actor: Actor,
  input: { paymentId: string; reason: string },
) {
  authorize(actor, "finance.refund");
  const reason = parseInput(z.string().trim().min(5, "Explique o motivo do reembolso.").max(500), input.reason);
  const row = await loadPaymentWithHolder(db, input.paymentId);
  if (row.payment.status !== "paid")
    throw new DomainError("state", "Só pagamentos confirmados podem ser reembolsados.");
  if (!provider || provider.id !== row.payment.provider)
    throw new DomainError("provider", "O provedor deste pagamento não está configurado.");
  await provider.refund(row.payment.providerRef ?? "");
  const now = new Date();
  if (row.registration) {
    const reg = row.registration;
    await db.transaction(async (tx) => {
      await tx.update(payments).set({ status: "refunded", refundedAt: now }).where(eq(payments.id, row.payment.id));
      await tx
        .update(registrations)
        .set({ status: "cancelled", cancelledAt: now, cancelReason: reason })
        .where(eq(registrations.id, reg.id));
      await recordAudit(tx, {
        actorId: actor.userId,
        action: "payment.refund",
        targetType: "payment",
        targetId: row.payment.id,
        details: { amountCents: row.payment.amountCents, reason, registrationId: reg.id },
      });
      await notify(tx, [reg.userId], {
        kind: "payment.refunded",
        title: "Pagamento reembolsado e inscrição cancelada",
        body: reason,
        link: "/conta/cursos",
      });
    });
    return;
  }
  const aff = row.affiliation!;
  await db.transaction(async (tx) => {
    await tx.update(payments).set({ status: "refunded", refundedAt: now }).where(eq(payments.id, row.payment.id));
    await tx
      .update(affiliations)
      .set({ status: "cancelled", cancelledAt: now, cancelReason: reason, autoRenew: false })
      .where(eq(affiliations.id, aff.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "payment.refund",
      targetType: "payment",
      targetId: row.payment.id,
      organizationId: aff.holderOrganizationId ?? undefined,
      details: { amountCents: row.payment.amountCents, reason },
    });
    await notify(tx, await holderNotifyIds(tx, aff), {
      kind: "payment.refunded",
      title: "Pagamento reembolsado e filiação cancelada",
      body: reason,
      link: "/conta/filiacoes",
    });
  });
}

/** Liga ou desliga a renovação automática (só com cartão). */
export async function setAutoRenew(db: Db, actor: Actor, affiliationId: string, on: boolean) {
  if (!z.uuid().safeParse(affiliationId).success) throw new DomainError("not_found", "Filiação não encontrada.");
  const [row] = await db
    .select({ aff: affiliations, orgType: organizations.type })
    .from(affiliations)
    .leftJoin(organizations, eq(organizations.id, affiliations.holderOrganizationId))
    .where(eq(affiliations.id, affiliationId))
    .limit(1);
  if (!row) throw new DomainError("not_found", "Filiação não encontrada.");
  const resource = affiliationResource(row.aff.holderUserId, row.aff.holderOrganizationId, row.orgType);
  authorize(actor, "affiliation.purchase", resource);
  if (row.aff.status !== "active") throw new DomainError("state", "Só filiações ativas podem ser renovadas.");
  if (on) {
    const [last] = await db
      .select({ method: payments.method })
      .from(payments)
      .where(and(eq(payments.affiliationId, affiliationId), eq(payments.status, "paid")))
      .limit(1);
    if (last?.method !== "card")
      throw new DomainError("auto_renew", "A renovação automática só funciona para filiações pagas com cartão.");
  }
  await db.transaction(async (tx) => {
    await tx.update(affiliations).set({ autoRenew: on }).where(eq(affiliations.id, affiliationId));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: on ? "affiliation.auto_renew.on" : "affiliation.auto_renew.off",
      targetType: "affiliation",
      targetId: affiliationId,
      organizationId: row.aff.holderOrganizationId ?? undefined,
    });
  });
}

// ---------------------------------------------------------------------------
// Consultas da pessoa
// ---------------------------------------------------------------------------

/** Filiações e pagamentos que a pessoa pode ver: as próprias e as das organizações que administra. */
export async function myAffiliations(db: Db, actor: Actor, now = new Date()) {
  if (!actor.userId) return [];
  const options = await purchaseOptions(db, actor);
  const orgIds = options.filter((o) => o.holder !== "self").map((o) => o.holder);
  const rows = await db
    .select({ aff: affiliations, plan: plans })
    .from(affiliations)
    .innerJoin(plans, eq(plans.id, affiliations.planId))
    .where(
      or(
        eq(affiliations.holderUserId, actor.userId),
        orgIds.length > 0 ? inArray(affiliations.holderOrganizationId, orgIds) : sql`false`,
      ),
    )
    .orderBy(desc(affiliations.createdAt));
  const ids = rows.map((r) => r.aff.id);
  const pays =
    ids.length === 0
      ? []
      : await db.select().from(payments).where(inArray(payments.affiliationId, ids)).orderBy(desc(payments.createdAt));
  return options.map((o) => {
    const mine = rows.filter((r) =>
      o.holder === "self" ? r.aff.holderUserId === actor.userId : r.aff.holderOrganizationId === o.holder,
    );
    const current = mine.find((r) => r.aff.status === "active" && r.aff.startsAt! <= now && r.aff.endsAt! > now);
    const upcoming = mine.find((r) => r.aff.status === "active" && r.aff.startsAt! > now);
    return {
      ...o,
      current: current ?? null,
      upcoming: upcoming ?? null,
      daysLeft: current ? Math.ceil((current.aff.endsAt!.getTime() - now.getTime()) / DAY) : null,
      periods: mine,
      payments: pays.filter((p) => mine.some((m) => m.aff.id === p.affiliationId)),
    };
  });
}

// ---------------------------------------------------------------------------
// Rotina diária: vencimentos, avisos, inadimplência e renovação automática
// ---------------------------------------------------------------------------

export async function runDailyAffiliationJobs(db: Db, provider: PaymentProvider | null, now = new Date()) {
  const result = { expired: 0, notices: 0, overdue: 0, renewals: 0 };

  // 1. Vencidas.
  const expired = await db
    .update(affiliations)
    .set({ status: "expired" })
    .where(and(eq(affiliations.status, "active"), lt(affiliations.endsAt, now)))
    .returning();
  result.expired = expired.length;
  for (const a of expired) {
    if (a.source === "instagram") {
      // Membro Apoiador (D-039): a renovação depende da conferência da equipe no Instagram.
      await db.insert(affiliationHistory).values({ affiliationId: a.id, event: "expired", actorId: null });
      await notify(db, await holderNotifyIds(db, a), {
        kind: "supporter.expired",
        title: "Seu acesso de Membro Apoiador venceu",
        body: "Se a sua assinatura no Instagram continua ativa, fale com a equipe para renovar.",
        link: "/apoiador",
      });
      continue;
    }
    await notify(db, await holderNotifyIds(db, a), {
      kind: "affiliation.expired",
      title: "Filiação vencida",
      body: "Renove para continuar com os benefícios.",
      link: "/apoiador",
    });
  }

  // 2. Cobranças em aberto passadas do vencimento (inadimplência).
  const overdue = await db
    .update(payments)
    .set({ status: "overdue" })
    .where(and(eq(payments.status, "pending"), lt(payments.dueDate, isoDate(now))))
    .returning({ id: payments.id });
  result.overdue = overdue.length;

  // 3. Avisos de vencimento (30, 7 e 1 dia antes), uma vez cada.
  const active = await db
    .select()
    .from(affiliations)
    .where(
      and(
        eq(affiliations.status, "active"),
        gt(affiliations.endsAt, now),
        lt(affiliations.endsAt, new Date(now.getTime() + 31 * DAY)),
      ),
    );
  for (const a of active) {
    const daysLeft = Math.ceil((a.endsAt!.getTime() - now.getTime()) / DAY);
    // Membro Apoiador: período curto, avisos só na revisão (7 dias antes do fim) e na véspera.
    const noticeDays: readonly number[] = a.source === "instagram" ? INSTAGRAM_NOTICE_DAYS : EXPIRY_NOTICE_DAYS;
    const due = noticeDays.filter((d) => daysLeft <= d && !a.expiryNotices.includes(d));
    if (due.length === 0) continue;
    // Se já existe próximo período pago, não precisa avisar.
    const [next] = await db
      .select({ id: affiliations.id })
      .from(affiliations)
      .where(and(eq(affiliations.renewalOf, a.id), eq(affiliations.status, "active")))
      .limit(1);
    await db
      .update(affiliations)
      .set({ expiryNotices: [...a.expiryNotices, ...due] })
      .where(eq(affiliations.id, a.id));
    if (next) continue;
    result.notices++;
    if (a.source === "instagram") {
      await notify(db, await holderNotifyIds(db, a), {
        kind: "supporter.review",
        title:
          daysLeft <= 1
            ? "Seu acesso de Membro Apoiador vence amanhã"
            : "A equipe vai conferir sua assinatura do Instagram",
        body: "Mantenha a assinatura ativa no Instagram para continuar com os benefícios.",
        link: "/apoiador",
      });
      continue;
    }
    await notify(db, await holderNotifyIds(db, a), {
      kind: "affiliation.expiring",
      title: `Filiação vence em ${daysLeft} ${daysLeft === 1 ? "dia" : "dias"}`,
      body: a.autoRenew ? "A renovação automática está ligada." : "Renove para não perder os benefícios.",
      link: "/conta/filiacoes",
    });
  }

  // 4. Renovação automática: cria a cobrança do próximo período.
  if (provider) {
    const toRenew = active.filter((a) => a.autoRenew && a.endsAt!.getTime() - now.getTime() <= AUTO_RENEW_DAYS * DAY);
    for (const a of toRenew) {
      const [existing] = await db
        .select({ id: affiliations.id })
        .from(affiliations)
        .where(and(eq(affiliations.renewalOf, a.id), ne(affiliations.status, "cancelled")))
        .limit(1);
      if (existing) continue;
      const [plan] = await db.select().from(plans).where(eq(plans.id, a.planId)).limit(1);
      if (!plan || plan.status !== "active") continue; // plano encerrado: aviso já foi enviado
      const created = await db.transaction(async (tx) => {
        const [aff] = await tx
          .insert(affiliations)
          .values({
            planId: plan.id,
            modality: plan.modality,
            holderUserId: a.holderUserId,
            holderOrganizationId: a.holderOrganizationId,
            autoRenew: true,
            renewalOf: a.id,
            createdBy: null,
          })
          .returning({ id: affiliations.id });
        const [pay] = await tx
          .insert(payments)
          .values({
            affiliationId: aff!.id,
            amountCents: plan.priceCents,
            method: "card",
            provider: provider.id,
            dueDate: isoDate(a.endsAt!),
          })
          .returning({ id: payments.id });
        await recordAudit(tx, {
          actorId: null,
          action: "affiliation.auto_renew.charge",
          targetType: "affiliation",
          targetId: aff!.id,
          organizationId: a.holderOrganizationId ?? undefined,
          details: { renewalOf: a.id, priceCents: plan.priceCents },
        });
        return { paymentId: pay!.id };
      });
      const charge = await provider
        .createCharge({
          paymentId: created.paymentId,
          amountCents: plan.priceCents,
          method: "card",
          description: `Renovação — ${plan.name}`,
          dueDate: isoDate(a.endsAt!),
          customer: { name: "", email: "" },
        })
        .catch(() => null);
      if (charge) {
        await db
          .update(payments)
          .set({ providerRef: charge.providerRef, checkoutUrl: charge.checkoutUrl ?? null })
          .where(eq(payments.id, created.paymentId));
      }
      result.renewals++;
      await notify(db, await holderNotifyIds(db, a), {
        kind: "affiliation.renewal",
        title: "Renovação automática em andamento",
        link: `/filiacao/pagamento/${created.paymentId}`,
      });
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Painel financeiro
// ---------------------------------------------------------------------------

export async function financeOverview(db: Db, actor: Actor, now = new Date()) {
  authorize(actor, "finance.view");
  const [activeByModality, revenueByMonth, revenueByModality, open, recent, courses] = await Promise.all([
    db
      .select({ modality: affiliations.modality, n: sql<number>`count(*)::int` })
      .from(affiliations)
      .where(and(eq(affiliations.status, "active"), gt(affiliations.endsAt, now)))
      .groupBy(affiliations.modality),
    db.execute<{ month: string; paid: number; refunded: number }>(sql`
      select to_char(date_trunc('month', paid_at at time zone 'America/Sao_Paulo'), 'YYYY-MM') as month,
             coalesce(sum(amount_cents) filter (where status = 'paid'), 0)::int as paid,
             coalesce(sum(amount_cents) filter (where status = 'refunded'), 0)::int as refunded
      from public.payments where paid_at is not null and paid_at > ${new Date(now.getTime() - 366 * DAY).toISOString()}::timestamptz
      group by 1 order by 1 desc
    `),
    db
      .select({ modality: affiliations.modality, total: sql<number>`coalesce(sum(${payments.amountCents}), 0)::int` })
      .from(payments)
      .innerJoin(affiliations, eq(affiliations.id, payments.affiliationId))
      .where(eq(payments.status, "paid"))
      .groupBy(affiliations.modality),
    listPayments(db, actor, { status: ["pending", "overdue"], limit: 100 }),
    listPayments(db, actor, { limit: 50 }),
    db
      .select({ total: sql<number>`coalesce(sum(${payments.amountCents}), 0)::int` })
      .from(payments)
      .where(and(eq(payments.status, "paid"), isNotNull(payments.registrationId))),
  ]);
  return {
    activeByModality: Object.fromEntries(activeByModality.map((r) => [r.modality, r.n])) as Partial<
      Record<Modality, number>
    >,
    revenueByMonth: [...revenueByMonth],
    revenueByModality: Object.fromEntries(revenueByModality.map((r) => [r.modality, r.total])) as Partial<
      Record<Modality, number>
    >,
    coursesRevenue: courses[0]?.total ?? 0,
    open,
    recent,
  };
}

export async function listPayments(
  db: Db,
  actor: Actor,
  f: { status?: ("pending" | "overdue" | "paid" | "failed" | "cancelled" | "refunded")[]; limit?: number } = {},
) {
  authorize(actor, "finance.view");
  return db
    .select({
      id: payments.id,
      amountCents: payments.amountCents,
      method: payments.method,
      status: payments.status,
      provider: payments.provider,
      dueDate: payments.dueDate,
      paidAt: payments.paidAt,
      receiptNumber: payments.receiptNumber,
      createdAt: payments.createdAt,
      modality: affiliations.modality,
      planName: sql<string>`coalesce(${plans.name}, ${offerings.title}, '—')`,
      holderName: sql<string>`coalesce(${organizations.name}, ${profiles.displayName}, '—')`,
    })
    .from(payments)
    .leftJoin(affiliations, eq(affiliations.id, payments.affiliationId))
    .leftJoin(plans, eq(plans.id, affiliations.planId))
    .leftJoin(registrations, eq(registrations.id, payments.registrationId))
    .leftJoin(offerings, eq(offerings.id, registrations.offeringId))
    .leftJoin(organizations, eq(organizations.id, affiliations.holderOrganizationId))
    .leftJoin(profiles, eq(profiles.id, sql`coalesce(${affiliations.holderUserId}, ${registrations.userId})`))
    .where(f.status ? inArray(payments.status, f.status) : isNotNull(payments.id))
    .orderBy(desc(payments.createdAt))
    .limit(Math.min(f.limit ?? 200, 5000));
}

/** Relatório CSV de pagamentos (separador ";" para abrir direto no Excel em português). */
export async function paymentsCsv(db: Db, actor: Actor) {
  const rows = await listPayments(db, actor, { limit: 5000 });
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = [
    "criado_em",
    "titular",
    "modalidade",
    "plano",
    "valor",
    "forma",
    "situacao",
    "vencimento",
    "pago_em",
    "comprovante",
  ];
  const lines = rows.map((r) =>
    [
      r.createdAt.toISOString(),
      r.holderName,
      r.modality ? MODALITY_LABELS[r.modality] : "Curso ou evento",
      r.planName,
      (r.amountCents / 100).toFixed(2).replace(".", ","),
      METHOD_LABELS[r.method],
      PAYMENT_STATUS_LABELS[r.status],
      r.dueDate,
      r.paidAt?.toISOString() ?? "",
      r.receiptNumber ?? "",
    ]
      .map(esc)
      .join(";"),
  );
  return "﻿" + [header.join(";"), ...lines].join("\r\n");
}

// ---------------------------------------------------------------------------
// Serviços usados por outros módulos (cursos e eventos)
// ---------------------------------------------------------------------------

/**
 * A pessoa tem alguma filiação ativa: individual, ou de organização (ou de uma
 * acima dela) em que participa. Base das condições especiais para filiados.
 */
export async function isAffiliated(db: Db, actor: Actor, now = new Date()): Promise<boolean> {
  if (!actor.userId) return false;
  const [individual] = await db
    .select({ id: affiliations.id })
    .from(affiliations)
    .where(
      and(
        eq(affiliations.holderUserId, actor.userId),
        eq(affiliations.status, "active"),
        lt(affiliations.startsAt, now),
        gt(affiliations.endsAt, now),
      ),
    )
    .limit(1);
  if (individual) return true;
  const chains = actor.memberships
    .filter((m) => m.status === "active")
    .map((m) => [m.organizationId, ...m.organizationAncestorIds]);
  if (chains.length === 0) return false;
  const flags = await organizationAffiliationFlags(db, [...new Set(chains.flat())], now);
  return chains.some((c) => mergeFlags(flags, c).active);
}

/** Cria (dentro da transação de quem chama) a cobrança de uma inscrição paga. */
export async function insertRegistrationPayment(
  tx: Db,
  p: {
    registrationId: string;
    amountCents: number;
    method: PaymentMethod;
    providerId: string;
    actorId: string;
    now: Date;
  },
) {
  const dueDate = isoDate(new Date(p.now.getTime() + (p.method === "card" ? 0 : 3 * DAY)));
  const [pay] = await tx
    .insert(payments)
    .values({
      registrationId: p.registrationId,
      amountCents: p.amountCents,
      method: p.method,
      provider: p.providerId,
      dueDate,
      createdBy: p.actorId,
    })
    .returning({ id: payments.id, dueDate: payments.dueDate });
  return pay!;
}

/** Pede a cobrança ao provedor; se falhar, o pagamento fica como recusado. */
export async function requestCharge(
  db: Db,
  provider: PaymentProvider,
  req: Parameters<PaymentProvider["createCharge"]>[0],
) {
  try {
    const charge = await provider.createCharge(req);
    await db
      .update(payments)
      .set({
        providerRef: charge.providerRef,
        pixCode: charge.pixCode ?? null,
        checkoutUrl: charge.checkoutUrl ?? null,
      })
      .where(eq(payments.id, req.paymentId));
  } catch (e) {
    await db.update(payments).set({ status: "failed" }).where(eq(payments.id, req.paymentId));
    console.error("Falha ao criar cobrança", e);
    throw new DomainError("provider", "Não foi possível gerar a cobrança. Tente de novo em alguns minutos.");
  }
}

/** Cancela cobranças em aberto de uma inscrição (desistência ou cancelamento da oferta). */
export async function cancelOpenRegistrationPayments(tx: Db, registrationIds: string[]) {
  if (registrationIds.length === 0) return;
  await tx
    .update(payments)
    .set({ status: "cancelled" })
    .where(and(inArray(payments.registrationId, registrationIds), inArray(payments.status, ["pending", "overdue"])));
}

/** Pagamentos de uma inscrição (para a página do curso e o histórico). */
export async function registrationPayments(db: Db, registrationIds: string[]) {
  if (registrationIds.length === 0) return [];
  return db
    .select()
    .from(payments)
    .where(inArray(payments.registrationId, registrationIds))
    .orderBy(desc(payments.createdAt));
}
