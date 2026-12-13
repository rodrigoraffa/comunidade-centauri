import { randomInt } from "node:crypto";
import { and, asc, count, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { PaymentMethod, PaymentProvider } from "@/adapters/payments";
import type { Db } from "@/lib/db";
import {
  attendance,
  certificates,
  offerings,
  offeringSessions,
  profiles,
  registrations,
  type OFFERING_FORMATS,
  type OFFERING_KINDS,
  type OFFERING_STATUSES,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import {
  cancelOpenRegistrationPayments,
  formatBRL,
  insertRegistrationPayment,
  isAffiliated,
  registrationPayments,
  requestCharge,
} from "@/modules/affiliations";
import { recordAudit } from "@/modules/audit";
import { notify, platformTeamIds } from "@/modules/notifications";
import { authorize, can, type Actor } from "@/modules/permissions";

export type OfferingKind = (typeof OFFERING_KINDS)[number];
export type OfferingFormat = (typeof OFFERING_FORMATS)[number];
export type OfferingStatus = (typeof OFFERING_STATUSES)[number];
export type RegistrationStatus = "pending_payment" | "confirmed" | "cancelled";

export const KIND_LABELS: Record<OfferingKind, string> = { course: "Curso", event: "Evento" };
export const FORMAT_LABELS: Record<OfferingFormat, string> = {
  online: "On-line",
  in_person: "Presencial",
  hybrid: "Híbrido",
};
export const OFFERING_STATUS_LABELS: Record<OfferingStatus, string> = {
  draft: "Rascunho",
  pending_approval: "Aguardando aprovação do preço",
  published: "Publicado",
  cancelled: "Cancelado",
  finished: "Encerrado",
};
export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  pending_payment: "Aguardando pagamento",
  confirmed: "Confirmada",
  cancelled: "Cancelada",
};

const TZ = "America/Sao_Paulo";

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/** "2026-12-20T19:30" (horário de Brasília, campo datetime-local) → Date. */
export function parseLocalDateTime(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  // Brasília não tem horário de verão desde 2019: UTC−3 o ano todo.
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Date → valor para campo datetime-local no horário de Brasília. */
export function toLocalInput(d: Date | null | undefined): string {
  if (!d) return "";
  const local = new Date(d.getTime() - 3 * 3_600_000);
  return local.toISOString().slice(0, 16);
}

export const formatDateTime = (d: Date) =>
  d.toLocaleString("pt-BR", { timeZone: TZ, dateStyle: "long", timeStyle: "short" });
export const formatDay = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: TZ, dateStyle: "long" });

export function offeringSlug(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/g, "");
}

// Sem letras e números que se confundem (I, O, 0, 1).
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Código público de validação, ex.: K7QM-2RXD-9HPA (≈ 60 bits). */
export function generateValidationCode(): string {
  const part = () => Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
  return `${part()}-${part()}-${part()}`;
}

export const CODE_PATTERN = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

/** Normaliza o que a pessoa digitou ("k7qm 2rxd 9hpa" → "K7QM-2RXD-9HPA"). */
export function normalizeCode(v: string): string | null {
  const raw = v.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (raw.length !== 12) return null;
  const code = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
  return CODE_PATTERN.test(code) ? code : null;
}

/** Preço que a pessoa paga: condição de filiado quando houver e ela tiver filiação ativa. */
export function priceFor(o: { priceCents: number; affiliatePriceCents: number | null }, affiliated: boolean) {
  if (affiliated && o.affiliatePriceCents !== null && o.affiliatePriceCents < o.priceCents)
    return { cents: o.affiliatePriceCents, affiliate: true };
  return { cents: o.priceCents, affiliate: false };
}

/** Frequência (%) a partir dos encontros com presença registrada. */
export function attendancePct(presentCount: number, sessionCount: number): number {
  if (sessionCount === 0) return 100;
  return Math.round((presentCount / sessionCount) * 100);
}

// ---------------------------------------------------------------------------
// Cadastro de cursos e eventos
// ---------------------------------------------------------------------------

const money = z
  .string()
  .trim()
  .regex(/^\d{1,7}([.,]\d{1,2})?$/, "Informe o valor em reais, ex.: 120,00.")
  .transform((v) => Math.round(Number(v.replace(",", ".")) * 100));

const localDate = (msg: string) =>
  z.string().transform((v, ctx) => {
    const d = parseLocalDateTime(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message: msg });
      return z.NEVER;
    }
    return d;
  });

const offeringSchema = z
  .object({
    kind: z.enum(["course", "event"], { error: "Escolha curso ou evento." }),
    title: z.string().trim().min(3, "Título muito curto.").max(140, "Use no máximo 140 caracteres."),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .max(80)
      .regex(/^([a-z0-9]+(-[a-z0-9]+)*)?$/, "Use só letras minúsculas, números e hífens.")
      .default(""),
    summary: z
      .string()
      .trim()
      .min(10, "Escreva um resumo de pelo menos 10 caracteres.")
      .max(300, "Até 300 caracteres."),
    description: z.string().trim().max(10000, "Até 10.000 caracteres.").default(""),
    format: z.enum(["online", "in_person", "hybrid"], { error: "Escolha o formato." }),
    location: z.string().trim().max(300, "Até 300 caracteres.").default(""),
    startsAt: localDate("Informe a data e hora de início."),
    endsAt: localDate("Informe a data e hora de término."),
    workloadHours: z.coerce.number().int("Use horas inteiras.").min(0).max(1000, "No máximo 1.000 horas."),
    seats: z
      .string()
      .trim()
      .default("")
      .transform((v) => (v === "" ? null : Number(v)))
      .pipe(z.number().int("Use um número inteiro.").min(1, "Pelo menos 1 vaga.").max(100000).nullable()),
    registrationClosesAt: z
      .string()
      .default("")
      .transform((v, ctx) => {
        if (v.trim() === "") return null;
        const d = parseLocalDateTime(v);
        if (!d) {
          ctx.addIssue({ code: "custom", message: "Data inválida." });
          return z.NEVER;
        }
        return d;
      }),
    price: z
      .string()
      .trim()
      .default("0")
      .transform((v) => (v === "" ? "0" : v))
      .pipe(money),
    affiliatePrice: z
      .string()
      .trim()
      .default("")
      .transform((v) => (v === "" ? null : v))
      .pipe(money.nullable()),
    /** Link de inscrição externa, ex.: Hotmart (D-047). Vazio = inscrição na plataforma. */
    externalUrl: z
      .string()
      .trim()
      .max(500, "Até 500 caracteres.")
      .default("")
      .refine(
        (v) => v === "" || /^https:\/\/[^\s/]+\.[^\s]+$/.test(v),
        "Use um endereço completo começando com https://",
      )
      .transform((v) => (v === "" ? null : v)),
    certificate: z.boolean().default(false),
    /** Inscrição só para Membros Apoiadores (D-039). */
    exclusive: z.boolean().default(false),
    minAttendancePct: z.coerce.number().int().min(0, "Entre 0 e 100.").max(100, "Entre 0 e 100.").default(75),
  })
  .superRefine((v, ctx) => {
    if (v.endsAt < v.startsAt)
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "O término vem depois do início." });
    if (v.affiliatePrice !== null && v.affiliatePrice > v.price)
      ctx.addIssue({ code: "custom", path: ["affiliatePrice"], message: "O valor para filiados não pode ser maior." });
    if (v.affiliatePrice !== null && v.price === 0)
      ctx.addIssue({
        code: "custom",
        path: ["affiliatePrice"],
        message: "Oferta gratuita não tem valor para filiados.",
      });
    if (v.format !== "online" && !v.location)
      ctx.addIssue({ code: "custom", path: ["location"], message: "Informe o local." });
    if (v.registrationClosesAt && v.registrationClosesAt > v.endsAt)
      ctx.addIssue({
        code: "custom",
        path: ["registrationClosesAt"],
        message: "As inscrições fecham antes do término.",
      });
  });

export type OfferingInput = z.input<typeof offeringSchema>;

async function loadOffering(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) throw new DomainError("not_found", "Curso ou evento não encontrado.");
  const [o] = await db.select().from(offerings).where(eq(offerings.id, id)).limit(1);
  if (!o) throw new DomainError("not_found", "Curso ou evento não encontrado.");
  return o;
}

async function uniqueSlug(db: Db, base: string, exceptId?: string) {
  const root = base || "oferta";
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    const [hit] = await db
      .select({ id: offerings.id })
      .from(offerings)
      .where(and(eq(offerings.slug, candidate), exceptId ? ne(offerings.id, exceptId) : undefined))
      .limit(1);
    if (!hit) return candidate;
  }
  throw new DomainError("slug", "Escolha outro endereço para a página.");
}

const toRow = (d: z.output<typeof offeringSchema>) => ({
  kind: d.kind,
  title: d.title,
  summary: d.summary,
  description: d.description,
  format: d.format,
  location: d.location || null,
  startsAt: d.startsAt,
  endsAt: d.endsAt,
  workloadHours: d.workloadHours,
  seats: d.seats,
  registrationClosesAt: d.registrationClosesAt,
  priceCents: d.price,
  affiliatePriceCents: d.affiliatePrice,
  externalUrl: d.externalUrl,
  certificate: d.certificate,
  audience: d.exclusive ? ("supporters" as const) : ("registered" as const),
  minAttendancePct: d.minAttendancePct,
});

export async function createOffering(db: Db, actor: Actor, input: OfferingInput) {
  authorize(actor, "courses.manage");
  const d = parseInput(offeringSchema, input);
  const slug = await uniqueSlug(db, d.slug || offeringSlug(d.title));
  return db.transaction(async (tx) => {
    const [o] = await tx
      .insert(offerings)
      .values({ ...toRow(d), slug, createdBy: actor.userId })
      .returning({ id: offerings.id, slug: offerings.slug });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "offering.create",
      targetType: "offering",
      targetId: o!.id,
      details: { title: d.title, priceCents: d.price, affiliatePriceCents: d.affiliatePrice },
    });
    return o!;
  });
}

export async function updateOffering(db: Db, actor: Actor, id: string, input: OfferingInput) {
  authorize(actor, "courses.manage");
  const o = await loadOffering(db, id);
  if (o.status === "cancelled" || o.status === "finished")
    throw new DomainError("state", "Oferta cancelada ou encerrada não pode ser alterada.");
  const d = parseInput(offeringSchema, input);
  if (o.approvedAt && (d.price !== o.priceCents || d.affiliatePrice !== o.affiliatePriceCents))
    throw new DomainError("price_locked", "O preço já foi aprovado e não pode mudar. Crie outra oferta se precisar.");
  if (o.status === "pending_approval" && (d.price !== o.priceCents || d.affiliatePrice !== o.affiliatePriceCents))
    throw new DomainError("state", "O preço está em aprovação. Aguarde ou peça que seja devolvido.");
  if (o.status === "published" && o.priceCents === 0 && d.price > 0)
    throw new DomainError("state", "Oferta publicada como gratuita não pode passar a ser paga.");
  const slug = d.slug && d.slug !== o.slug ? await uniqueSlug(db, d.slug, o.id) : o.slug;
  await db.transaction(async (tx) => {
    await tx
      .update(offerings)
      .set({ ...toRow(d), slug })
      .where(eq(offerings.id, o.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "offering.update",
      targetType: "offering",
      targetId: o.id,
    });
  });
}

/**
 * Publica. Oferta gratuita é publicada pela administração; oferta paga vai
 * para aprovação do preço pelo superadministrador (decisão institucional).
 */
export async function publishOffering(db: Db, actor: Actor, id: string) {
  authorize(actor, "courses.manage");
  const o = await loadOffering(db, id);
  if (o.status !== "draft") throw new DomainError("state", "Só rascunhos podem ser publicados.");
  const now = new Date();
  if (o.priceCents > 0 && !o.approvedAt) {
    await db.transaction(async (tx) => {
      await tx
        .update(offerings)
        .set({ status: "pending_approval", submittedBy: actor.userId })
        .where(eq(offerings.id, o.id));
      await recordAudit(tx, {
        actorId: actor.userId,
        action: "offering.submit",
        targetType: "offering",
        targetId: o.id,
        details: { priceCents: o.priceCents, affiliatePriceCents: o.affiliatePriceCents },
      });
      await notify(
        tx,
        await platformTeamIds(tx, ["super_admin"]),
        {
          kind: "offering.approval",
          title: `Preço para aprovar: ${o.title}`,
          body: `${formatBRL(o.priceCents)}${o.affiliatePriceCents !== null ? ` (filiados: ${formatBRL(o.affiliatePriceCents)})` : ""}`,
          link: `/admin/cursos/${o.id}`,
        },
        actor.userId,
      );
    });
    return { status: "pending_approval" as const };
  }
  await db.transaction(async (tx) => {
    await tx.update(offerings).set({ status: "published", publishedAt: now }).where(eq(offerings.id, o.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "offering.publish",
      targetType: "offering",
      targetId: o.id,
    });
  });
  return { status: "published" as const };
}

/** Superadministrador aprova o preço (e publica) ou devolve para rascunho. */
export async function reviewOfferingPrice(db: Db, actor: Actor, id: string, approve: boolean) {
  authorize(actor, "courses.approve");
  const o = await loadOffering(db, id);
  if (o.status !== "pending_approval") throw new DomainError("state", "Esta oferta não está aguardando aprovação.");
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(offerings)
      .set(
        approve
          ? { status: "published", approvedBy: actor.userId, approvedAt: now, publishedAt: now }
          : { status: "draft" },
      )
      .where(eq(offerings.id, o.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: approve ? "offering.approve" : "offering.return",
      targetType: "offering",
      targetId: o.id,
      details: { priceCents: o.priceCents, affiliatePriceCents: o.affiliatePriceCents },
    });
    await notify(
      tx,
      [o.submittedBy],
      {
        kind: "offering.reviewed",
        title: approve ? `Preço aprovado e publicado: ${o.title}` : `Preço devolvido: ${o.title}`,
        link: `/admin/cursos/${o.id}`,
      },
      actor.userId,
    );
  });
}

/** Cancela a oferta: inscrições pendentes são canceladas; pagas ficam para reembolso no painel financeiro. */
export async function cancelOffering(db: Db, actor: Actor, input: { id: string; reason: string }) {
  authorize(actor, "courses.manage");
  const reason = parseInput(z.string().trim().min(5, "Explique o motivo.").max(500), input.reason);
  const o = await loadOffering(db, input.id);
  if (o.status === "cancelled" || o.status === "finished")
    throw new DomainError("state", "Esta oferta já foi encerrada ou cancelada.");
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.update(offerings).set({ status: "cancelled", cancelReason: reason }).where(eq(offerings.id, o.id));
    const regs = await tx
      .select({ id: registrations.id, userId: registrations.userId, status: registrations.status })
      .from(registrations)
      .where(and(eq(registrations.offeringId, o.id), ne(registrations.status, "cancelled")));
    const pending = regs.filter((r) => r.status === "pending_payment").map((r) => r.id);
    await cancelOpenRegistrationPayments(tx, pending);
    if (pending.length)
      await tx
        .update(registrations)
        .set({ status: "cancelled", cancelledAt: now, cancelReason: "Oferta cancelada" })
        .where(inArray(registrations.id, pending));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "offering.cancel",
      targetType: "offering",
      targetId: o.id,
      details: { reason, registrations: regs.length },
    });
    await notify(
      tx,
      regs.map((r) => r.userId),
      {
        kind: "offering.cancelled",
        title: `${KIND_LABELS[o.kind]} cancelado: ${o.title}`,
        body: o.priceCents > 0 ? `${reason} Quem pagou será reembolsado; acompanhe pela Central de Suporte.` : reason,
        link: `/cursos/${o.slug}`,
      },
      actor.userId,
    );
  });
}

/** Encerra a oferta (libera a emissão de certificados). */
export async function finishOffering(db: Db, actor: Actor, id: string) {
  authorize(actor, "courses.manage");
  const o = await loadOffering(db, id);
  if (o.status !== "published") throw new DomainError("state", "Só ofertas publicadas podem ser encerradas.");
  await db.transaction(async (tx) => {
    await tx.update(offerings).set({ status: "finished" }).where(eq(offerings.id, o.id));
    await cancelOpenRegistrationPayments(
      tx,
      (
        await tx
          .select({ id: registrations.id })
          .from(registrations)
          .where(and(eq(registrations.offeringId, o.id), eq(registrations.status, "pending_payment")))
      ).map((r) => r.id),
    );
    await tx
      .update(registrations)
      .set({ status: "cancelled", cancelledAt: new Date(), cancelReason: "Pagamento não concluído" })
      .where(and(eq(registrations.offeringId, o.id), eq(registrations.status, "pending_payment")));
    await recordAudit(tx, { actorId: actor.userId, action: "offering.finish", targetType: "offering", targetId: o.id });
  });
}

export async function deleteDraftOffering(db: Db, actor: Actor, id: string) {
  authorize(actor, "courses.manage");
  const o = await loadOffering(db, id);
  if (o.status !== "draft") throw new DomainError("state", "Só rascunhos podem ser apagados.");
  const [{ n }] = await db.select({ n: count() }).from(registrations).where(eq(registrations.offeringId, o.id));
  if (n > 0) throw new DomainError("state", "Já há inscrições: cancele a oferta em vez de apagar.");
  await db.transaction(async (tx) => {
    await tx.delete(offerings).where(eq(offerings.id, o.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "offering.delete",
      targetType: "offering",
      targetId: o.id,
      details: { title: o.title },
    });
  });
  return o.coverPath;
}

// Capa (D-048) ------------------------------------------------------------------

/** Troca ou remove a capa. Devolve o caminho anterior, para apagar o arquivo. */
export async function setOfferingCover(db: Db, actor: Actor, id: string, path: string | null) {
  authorize(actor, "courses.manage");
  const o = await loadOffering(db, id);
  await db.transaction(async (tx) => {
    await tx.update(offerings).set({ coverPath: path }).where(eq(offerings.id, o.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: path ? "offering.cover_set" : "offering.cover_remove",
      targetType: "offering",
      targetId: o.id,
    });
  });
  return o.coverPath;
}

/**
 * Caminho da capa que o ator pode ver: a mesma regra da página do curso
 * (rascunho e aguardando aprovação só para quem administra cursos).
 */
export async function offeringCoverFor(db: Db, actor: Actor, slug: string) {
  const [o] = await db
    .select({ status: offerings.status, coverPath: offerings.coverPath })
    .from(offerings)
    .where(eq(offerings.slug, slug))
    .limit(1);
  if (!o?.coverPath) return null;
  const hidden = o.status === "draft" || o.status === "pending_approval";
  if (hidden && !can(actor, "courses.manage")) return null;
  return { path: o.coverPath, public: !hidden };
}

// Encontros (base da presença) -------------------------------------------------

const sessionSchema = z.object({
  offeringId: z.uuid(),
  title: z.string().trim().min(2, "Dê um nome ao encontro.").max(140),
  startsAt: localDate("Informe data e hora."),
});

export async function addSession(db: Db, actor: Actor, input: z.input<typeof sessionSchema>) {
  authorize(actor, "courses.manage");
  const d = parseInput(sessionSchema, input);
  const o = await loadOffering(db, d.offeringId);
  if (o.status === "cancelled") throw new DomainError("state", "Oferta cancelada.");
  await db.insert(offeringSessions).values({ offeringId: o.id, title: d.title, startsAt: d.startsAt });
}

export async function removeSession(db: Db, actor: Actor, sessionId: string) {
  authorize(actor, "courses.manage");
  if (!z.uuid().safeParse(sessionId).success) throw new DomainError("not_found", "Encontro não encontrado.");
  const [{ n }] = await db.select({ n: count() }).from(attendance).where(eq(attendance.sessionId, sessionId));
  if (n > 0) throw new DomainError("state", "Este encontro já tem presença registrada.");
  await db.delete(offeringSessions).where(eq(offeringSessions.id, sessionId));
}

// ---------------------------------------------------------------------------
// Páginas públicas e inscrição
// ---------------------------------------------------------------------------

async function seatsTaken(db: Db, offeringId: string) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(registrations)
    .where(and(eq(registrations.offeringId, offeringId), ne(registrations.status, "cancelled")));
  return n;
}

/** Próximos e em andamento (catálogo público). */
export async function listPublishedOfferings(
  db: Db,
  f: { kind?: OfferingKind; limit?: number } = {},
  now = new Date(),
) {
  return db
    .select({
      id: offerings.id,
      kind: offerings.kind,
      slug: offerings.slug,
      title: offerings.title,
      summary: offerings.summary,
      format: offerings.format,
      location: offerings.location,
      startsAt: offerings.startsAt,
      endsAt: offerings.endsAt,
      workloadHours: offerings.workloadHours,
      priceCents: offerings.priceCents,
      affiliatePriceCents: offerings.affiliatePriceCents,
      externalUrl: offerings.externalUrl,
      coverPath: offerings.coverPath,
      certificate: offerings.certificate,
      audience: offerings.audience,
    })
    .from(offerings)
    .where(
      and(
        eq(offerings.status, "published"),
        gt(offerings.endsAt, now),
        f.kind ? eq(offerings.kind, f.kind) : undefined,
      ),
    )
    .orderBy(asc(offerings.startsAt))
    .limit(Math.min(f.limit ?? 60, 200));
}

function registrationClosedReason(o: typeof offerings.$inferSelect, taken: number, now: Date): string | null {
  if (o.status !== "published") return "As inscrições não estão abertas.";
  if (o.registrationClosesAt && o.registrationClosesAt < now) return "As inscrições foram encerradas.";
  if (o.endsAt < now) return "Esta atividade já terminou.";
  if (o.seats !== null && taken >= o.seats) return "As vagas se esgotaram.";
  return null;
}

/** Página pública da oferta com o que a pessoa pode fazer. */
export async function getOfferingPage(db: Db, actor: Actor, slug: string, now = new Date()) {
  const [o] = await db.select().from(offerings).where(eq(offerings.slug, slug)).limit(1);
  const manager = can(actor, "courses.manage");
  if (!o || (o.status === "draft" && !manager) || (o.status === "pending_approval" && !manager))
    throw new DomainError("not_found", "Curso ou evento não encontrado.");
  const [sessions, taken, mine, affiliated] = await Promise.all([
    db
      .select()
      .from(offeringSessions)
      .where(eq(offeringSessions.offeringId, o.id))
      .orderBy(asc(offeringSessions.startsAt)),
    seatsTaken(db, o.id),
    actor.userId
      ? db
          .select()
          .from(registrations)
          .where(and(eq(registrations.offeringId, o.id), eq(registrations.userId, actor.userId)))
          .orderBy(desc(registrations.createdAt))
          .limit(1)
      : Promise.resolve([]),
    isAffiliated(db, actor, now),
  ]);
  const myRegistration = mine[0] && mine[0].status !== "cancelled" ? mine[0] : null;
  const pays = myRegistration ? await registrationPayments(db, [myRegistration.id]) : [];
  const [certificate] = myRegistration
    ? await db
        .select({ code: certificates.code, revokedAt: certificates.revokedAt })
        .from(certificates)
        .where(eq(certificates.registrationId, myRegistration.id))
        .limit(1)
    : [];
  return {
    offering: o,
    sessions,
    seatsLeft: o.seats === null ? null : Math.max(0, o.seats - taken),
    closedReason: registrationClosedReason(o, taken, now),
    /** Oferta exclusiva e o ator não é Membro Apoiador. */
    supportersOnly: !can(actor, "audience.view", { kind: "audience", level: o.audience }),
    price: priceFor(o, affiliated),
    affiliated,
    myRegistration,
    openPayment: pays.find((p) => p.status === "pending" || p.status === "overdue") ?? null,
    certificate: certificate ?? null,
  };
}

const registerSchema = z.object({
  offeringId: z.uuid(),
  method: z.enum(["pix", "card", "boleto"]).optional(),
});

/**
 * Inscrição. Gratuita (ou gratuita para filiados) confirma na hora; paga cria
 * a cobrança e a vaga fica reservada até o pagamento ou a desistência.
 */
export async function register(
  db: Db,
  provider: PaymentProvider | null,
  actor: Actor,
  input: z.input<typeof registerSchema>,
  customer: { name: string; email: string },
  now = new Date(),
) {
  authorize(actor, "course.register");
  const d = parseInput(registerSchema, input);
  const affiliated = await isAffiliated(db, actor, now);

  const created = await db.transaction(async (tx) => {
    // Trava a oferta para a contagem de vagas não estourar com inscrições simultâneas.
    const [o] = await tx.select().from(offerings).where(eq(offerings.id, d.offeringId)).for("update").limit(1);
    if (!o) throw new DomainError("not_found", "Curso ou evento não encontrado.");
    if (o.externalUrl)
      throw new DomainError("external", "A inscrição deste curso é feita pelo link externo, fora da plataforma.");
    // Oferta exclusiva: só Membro Apoiador se inscreve (a vitrine continua aberta).
    authorize(actor, "audience.view", { kind: "audience", level: o.audience });
    const [existing] = await tx
      .select({ id: registrations.id })
      .from(registrations)
      .where(
        and(
          eq(registrations.offeringId, o.id),
          eq(registrations.userId, actor.userId!),
          ne(registrations.status, "cancelled"),
        ),
      )
      .limit(1);
    if (existing) throw new DomainError("duplicate", "Você já está inscrito.");
    const taken = await seatsTaken(tx, o.id);
    const closed = registrationClosedReason(o, taken, now);
    if (closed) throw new DomainError("closed", closed);
    const price = priceFor(o, affiliated);
    if (price.cents > 0) {
      if (!provider) throw new DomainError("disabled", "O pagamento ainda não está disponível.");
      if (!d.method || !provider.methods.includes(d.method as PaymentMethod))
        throw new DomainError("method", "Escolha a forma de pagamento.");
    }
    const [reg] = await tx
      .insert(registrations)
      .values({
        offeringId: o.id,
        userId: actor.userId!,
        status: price.cents === 0 ? "confirmed" : "pending_payment",
        priceCents: price.cents,
        affiliatePrice: price.affiliate,
        confirmedAt: price.cents === 0 ? now : null,
      })
      .returning({ id: registrations.id });
    const pay =
      price.cents > 0
        ? await insertRegistrationPayment(tx, {
            registrationId: reg!.id,
            amountCents: price.cents,
            method: d.method!,
            providerId: provider!.id,
            actorId: actor.userId!,
            now,
          })
        : null;
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "registration.create",
      targetType: "registration",
      targetId: reg!.id,
      details: { offeringId: o.id, priceCents: price.cents, affiliatePrice: price.affiliate },
    });
    if (price.cents === 0)
      await notify(tx, [actor.userId], {
        kind: "registration.confirmed",
        title: `Inscrição confirmada: ${o.title}`,
        body: `${KIND_LABELS[o.kind]} em ${formatDateTime(o.startsAt)}.`,
        link: `/cursos/${o.slug}`,
      });
    return { registrationId: reg!.id, offering: o, payment: pay, cents: price.cents };
  });

  if (created.payment && provider) {
    await requestCharge(db, provider, {
      paymentId: created.payment.id,
      amountCents: created.cents,
      method: d.method!,
      description: `Inscrição — ${created.offering.title}`,
      dueDate: created.payment.dueDate,
      customer,
    });
  }
  return { registrationId: created.registrationId, paymentId: created.payment?.id ?? null };
}

/** Desistência: gratuita ou ainda não paga. Inscrição paga se cancela pela Central de Suporte (reembolso). */
export async function cancelMyRegistration(db: Db, actor: Actor, registrationId: string, now = new Date()) {
  authorize(actor, "course.register");
  if (!z.uuid().safeParse(registrationId).success) throw new DomainError("not_found", "Inscrição não encontrada.");
  const [r] = await db
    .select({ reg: registrations, startsAt: offerings.startsAt })
    .from(registrations)
    .innerJoin(offerings, eq(offerings.id, registrations.offeringId))
    .where(and(eq(registrations.id, registrationId), eq(registrations.userId, actor.userId!)))
    .limit(1);
  if (!r || r.reg.status === "cancelled") throw new DomainError("not_found", "Inscrição não encontrada.");
  if (r.reg.status === "confirmed" && r.reg.priceCents > 0)
    throw new DomainError(
      "paid",
      "Inscrição paga: para cancelar e pedir reembolso, abra um chamado na Central de Suporte.",
    );
  if (r.startsAt < now && r.reg.status === "confirmed") throw new DomainError("started", "A atividade já começou.");
  await db.transaction(async (tx) => {
    await cancelOpenRegistrationPayments(tx, [r.reg.id]);
    await tx
      .update(registrations)
      .set({ status: "cancelled", cancelledAt: now, cancelReason: "Desistência" })
      .where(eq(registrations.id, r.reg.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "registration.cancel",
      targetType: "registration",
      targetId: r.reg.id,
    });
  });
}

/** Histórico de participação da pessoa (Documento Mestre 5.9). */
export async function myRegistrations(db: Db, actor: Actor) {
  if (!actor.userId) return [];
  const rows = await db
    .select({
      id: registrations.id,
      status: registrations.status,
      priceCents: registrations.priceCents,
      createdAt: registrations.createdAt,
      offering: {
        id: offerings.id,
        slug: offerings.slug,
        title: offerings.title,
        kind: offerings.kind,
        startsAt: offerings.startsAt,
        endsAt: offerings.endsAt,
        status: offerings.status,
        workloadHours: offerings.workloadHours,
      },
      certificateCode: certificates.code,
      certificateRevoked: certificates.revokedAt,
    })
    .from(registrations)
    .innerJoin(offerings, eq(offerings.id, registrations.offeringId))
    .leftJoin(certificates, eq(certificates.registrationId, registrations.id))
    .where(eq(registrations.userId, actor.userId))
    .orderBy(desc(offerings.startsAt));
  return rows;
}

// ---------------------------------------------------------------------------
// Administração: inscritos, presença, certificados, relatórios
// ---------------------------------------------------------------------------

export async function listOfferingsForAdmin(db: Db, actor: Actor) {
  authorize(actor, "courses.manage");
  return db
    .select({
      id: offerings.id,
      kind: offerings.kind,
      slug: offerings.slug,
      title: offerings.title,
      status: offerings.status,
      startsAt: offerings.startsAt,
      priceCents: offerings.priceCents,
      seats: offerings.seats,
      confirmed: sql<number>`(select count(*)::int from public.registrations r where r.offering_id = public.offerings.id and r.status = 'confirmed')`,
      pending: sql<number>`(select count(*)::int from public.registrations r where r.offering_id = public.offerings.id and r.status = 'pending_payment')`,
      certificates: sql<number>`(select count(*)::int from public.certificates c join public.registrations r on r.id = c.registration_id where r.offering_id = public.offerings.id and c.revoked_at is null)`,
    })
    .from(offerings)
    .orderBy(desc(offerings.startsAt))
    .limit(500);
}

/** Painel da oferta: inscritos, presença por encontro, frequência e certificados. */
export async function getOfferingAdmin(db: Db, actor: Actor, id: string) {
  authorize(actor, "courses.manage");
  const o = await loadOffering(db, id);
  const [sessions, regs, marks, certs] = await Promise.all([
    db
      .select()
      .from(offeringSessions)
      .where(eq(offeringSessions.offeringId, o.id))
      .orderBy(asc(offeringSessions.startsAt)),
    db
      .select({
        id: registrations.id,
        userId: registrations.userId,
        status: registrations.status,
        priceCents: registrations.priceCents,
        affiliatePrice: registrations.affiliatePrice,
        createdAt: registrations.createdAt,
        name: profiles.displayName,
      })
      .from(registrations)
      .innerJoin(profiles, eq(profiles.id, registrations.userId))
      .where(eq(registrations.offeringId, o.id))
      .orderBy(asc(profiles.displayName)),
    db
      .select({
        registrationId: attendance.registrationId,
        sessionId: attendance.sessionId,
        present: attendance.present,
      })
      .from(attendance)
      .innerJoin(registrations, eq(registrations.id, attendance.registrationId))
      .where(eq(registrations.offeringId, o.id)),
    db
      .select({
        id: certificates.id,
        registrationId: certificates.registrationId,
        code: certificates.code,
        revokedAt: certificates.revokedAt,
      })
      .from(certificates)
      .innerJoin(registrations, eq(registrations.id, certificates.registrationId))
      .where(eq(registrations.offeringId, o.id)),
  ]);
  const present = new Map<string, Set<string>>();
  for (const m of marks)
    if (m.present)
      (present.get(m.registrationId) ?? present.set(m.registrationId, new Set()).get(m.registrationId)!).add(
        m.sessionId,
      );
  const certByReg = new Map(certs.map((c) => [c.registrationId, c]));
  const rows = regs.map((r) => {
    const pct = attendancePct(present.get(r.id)?.size ?? 0, sessions.length);
    return {
      ...r,
      present: present.get(r.id) ?? new Set<string>(),
      attendancePct: pct,
      eligible: r.status === "confirmed" && pct >= o.minAttendancePct,
      certificate: certByReg.get(r.id) ?? null,
    };
  });
  return { offering: o, sessions, registrations: rows };
}

const attendanceSchema = z.object({
  sessionId: z.uuid(),
  presentIds: z.array(z.uuid()).max(5000),
});

/** Registra a presença de um encontro: marcados presentes, os demais confirmados ausentes. */
export async function recordAttendance(db: Db, actor: Actor, input: z.input<typeof attendanceSchema>) {
  authorize(actor, "courses.manage");
  const d = parseInput(attendanceSchema, input);
  const [s] = await db.select().from(offeringSessions).where(eq(offeringSessions.id, d.sessionId)).limit(1);
  if (!s) throw new DomainError("not_found", "Encontro não encontrado.");
  const regs = await db
    .select({ id: registrations.id })
    .from(registrations)
    .where(and(eq(registrations.offeringId, s.offeringId), eq(registrations.status, "confirmed")));
  if (regs.length === 0) return { present: 0, absent: 0 };
  const presentSet = new Set(d.presentIds);
  const now = new Date();
  await db.transaction(async (tx) => {
    for (const r of regs) {
      await tx
        .insert(attendance)
        .values({
          registrationId: r.id,
          sessionId: s.id,
          present: presentSet.has(r.id),
          recordedBy: actor.userId,
          recordedAt: now,
        })
        .onConflictDoUpdate({
          target: [attendance.registrationId, attendance.sessionId],
          set: { present: presentSet.has(r.id), recordedBy: actor.userId, recordedAt: now },
        });
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "attendance.record",
      targetType: "offering_session",
      targetId: s.id,
      details: { present: regs.filter((r) => presentSet.has(r.id)).length, total: regs.length },
    });
  });
  const p = regs.filter((r) => presentSet.has(r.id)).length;
  return { present: p, absent: regs.length - p };
}

/**
 * Emite certificados para quem tem inscrição confirmada e frequência mínima.
 * Só depois de a oferta terminar. Não emite de novo para quem já tem.
 */
export async function issueCertificates(db: Db, actor: Actor, offeringId: string, now = new Date()) {
  authorize(actor, "courses.manage");
  const data = await getOfferingAdmin(db, actor, offeringId);
  const o = data.offering;
  if (!o.certificate) throw new DomainError("no_certificate", "Esta oferta não emite certificado.");
  if (o.status !== "finished") throw new DomainError("state", "Encerre a oferta antes de emitir os certificados.");
  const toIssue = data.registrations.filter((r) => r.eligible && !r.certificate);
  if (toIssue.length === 0) return { issued: 0 };
  await db.transaction(async (tx) => {
    for (const r of toIssue) {
      // Código aleatório; em caso raríssimo de colisão, tenta outro.
      for (let attempt = 0; attempt < 5; attempt++) {
        const inserted = await tx
          .insert(certificates)
          .values({
            code: generateValidationCode(),
            registrationId: r.id,
            holderName: r.name,
            offeringTitle: o.title,
            offeringKind: o.kind,
            workloadHours: o.workloadHours,
            startsAt: o.startsAt,
            endsAt: o.endsAt,
            issuedBy: actor.userId,
            issuedAt: now,
          })
          .onConflictDoNothing({ target: certificates.code })
          .returning({ id: certificates.id });
        if (inserted.length) break;
      }
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "certificate.issue",
      targetType: "offering",
      targetId: o.id,
      details: { issued: toIssue.length },
    });
    await notify(
      tx,
      toIssue.map((r) => r.userId),
      {
        kind: "certificate.issued",
        title: `Certificado disponível: ${o.title}`,
        link: "/conta/cursos",
      },
      actor.userId,
    );
  });
  return { issued: toIssue.length };
}

export async function revokeCertificate(db: Db, actor: Actor, input: { certificateId: string; reason: string }) {
  authorize(actor, "courses.manage");
  const reason = parseInput(z.string().trim().min(5, "Explique o motivo.").max(500), input.reason);
  if (!z.uuid().safeParse(input.certificateId).success)
    throw new DomainError("not_found", "Certificado não encontrado.");
  const [c] = await db.select().from(certificates).where(eq(certificates.id, input.certificateId)).limit(1);
  if (!c || c.revokedAt) throw new DomainError("not_found", "Certificado não encontrado.");
  await db.transaction(async (tx) => {
    await tx
      .update(certificates)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where(eq(certificates.id, c.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "certificate.revoke",
      targetType: "certificate",
      targetId: c.id,
      details: { code: c.code, reason },
    });
  });
}

/** Lista de inscritos em CSV (separador ";"). Só nome, situação e frequência: sem e-mail. */
export async function registrationsCsv(db: Db, actor: Actor, offeringId: string) {
  const data = await getOfferingAdmin(db, actor, offeringId);
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = ["nome", "situacao", "valor", "condicao_filiado", "inscrito_em", "frequencia_pct", "certificado"];
  const lines = data.registrations.map((r) =>
    [
      r.name,
      REGISTRATION_STATUS_LABELS[r.status],
      (r.priceCents / 100).toFixed(2).replace(".", ","),
      r.affiliatePrice ? "sim" : "não",
      r.createdAt.toISOString(),
      r.status === "confirmed" ? r.attendancePct : "",
      r.certificate && !r.certificate.revokedAt ? r.certificate.code : "",
    ]
      .map(esc)
      .join(";"),
  );
  return "﻿" + [header.join(";"), ...lines].join("\r\n");
}

/** Números para o painel (Documento Mestre 7.6: cursos realizados). */
export async function coursesStats(db: Db) {
  const [row] = await db
    .select({
      finished: sql<number>`count(*) filter (where ${offerings.status} = 'finished')::int`,
      published: sql<number>`count(*) filter (where ${offerings.status} = 'published')::int`,
    })
    .from(offerings);
  const [certs] = await db.select({ n: count() }).from(certificates).where(isNull(certificates.revokedAt));
  return { finished: row?.finished ?? 0, published: row?.published ?? 0, certificates: certs?.n ?? 0 };
}

// ---------------------------------------------------------------------------
// Certificados: validação pública e download
// ---------------------------------------------------------------------------

/** Validação pública pelo código. Mostra só o que está impresso no certificado. */
export async function verifyCertificate(db: Db, rawCode: string) {
  const code = normalizeCode(rawCode);
  if (!code) return null;
  const [c] = await db
    .select({
      code: certificates.code,
      holderName: certificates.holderName,
      offeringTitle: certificates.offeringTitle,
      offeringKind: certificates.offeringKind,
      workloadHours: certificates.workloadHours,
      startsAt: certificates.startsAt,
      endsAt: certificates.endsAt,
      issuedAt: certificates.issuedAt,
      revokedAt: certificates.revokedAt,
    })
    .from(certificates)
    .where(eq(certificates.code, code))
    .limit(1);
  return c ?? null;
}

/** Certificado para download: só o titular ou a administração. */
export async function getCertificateForDownload(db: Db, actor: Actor, rawCode: string) {
  const code = normalizeCode(rawCode);
  if (!code || !actor.userId) throw new DomainError("not_found", "Certificado não encontrado.");
  const [row] = await db
    .select({ cert: certificates, userId: registrations.userId })
    .from(certificates)
    .innerJoin(registrations, eq(registrations.id, certificates.registrationId))
    .where(eq(certificates.code, code))
    .limit(1);
  if (!row || row.cert.revokedAt) throw new DomainError("not_found", "Certificado não encontrado.");
  if (row.userId !== actor.userId && !can(actor, "courses.manage"))
    throw new DomainError("not_found", "Certificado não encontrado.");
  return row.cert;
}

/** Texto do certificado. */
export function certificateBody(c: {
  offeringKind: OfferingKind;
  offeringTitle: string;
  workloadHours: number;
  startsAt: Date;
  endsAt: Date;
}) {
  const verb = c.offeringKind === "course" ? "concluiu o curso" : "participou do evento";
  const sameDay = formatDay(c.startsAt) === formatDay(c.endsAt);
  const when = sameDay ? `em ${formatDay(c.startsAt)}` : `de ${formatDay(c.startsAt)} a ${formatDay(c.endsAt)}`;
  const hours =
    c.workloadHours > 0 ? `, com carga horária de ${c.workloadHours} ${c.workloadHours === 1 ? "hora" : "horas"}` : "";
  return `${verb} “${c.offeringTitle}”, realizado ${when}${hours}, promovido pela Comunidade Centauri.`;
}
