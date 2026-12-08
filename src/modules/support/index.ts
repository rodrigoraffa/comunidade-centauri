import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { FileStorage } from "@/adapters/storage/types";
import type { Db } from "@/lib/db";
import {
  platformRoles,
  profiles,
  ticketAttachments,
  ticketMessages,
  tickets,
  type TICKET_CATEGORIES,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { checkFile, safeFileName, typeFromName } from "@/modules/library";
import { notify, platformTeamIds } from "@/modules/notifications";
import { authorize, can, type Actor } from "@/modules/permissions";

export type TicketCategory = (typeof TICKET_CATEGORIES)[number];
export type TicketStatus = "open" | "in_progress" | "waiting_user" | "resolved" | "closed";

export const CATEGORY_LABELS: Record<TicketCategory, string> = {
  platform: "Dúvidas sobre a plataforma",
  technical: "Problemas técnicos",
  affiliation: "Filiações e pagamentos",
  library: "Biblioteca",
  clubs: "Criação de clubes",
  seal: "Selo Centauri",
  courses: "Cursos e eventos",
  partnership: "Parcerias",
  other: "Outros assuntos",
};

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Aberto",
  in_progress: "Em atendimento",
  waiting_user: "Aguardando sua resposta",
  resolved: "Resolvido",
  closed: "Encerrado",
};

/** Identificador mostrado às pessoas. */
export const ticketCode = (n: number) => `CC-${String(n).padStart(5, "0")}`;

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS = 5;
const ATTACHMENT_TYPES = { pdf: "pdf", png: "png", jpeg: "jpg", webp: "webp" } as const;
export const ATTACHMENT_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp";

const LIMIT_PER_HOUR = 5;
const HOUR = 3_600_000;

// ---------------------------------------------------------------------------

async function loadTicket(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) throw new DomainError("not_found", "Chamado não encontrado.");
  const [t] = await db.select().from(tickets).where(eq(tickets.id, id)).limit(1);
  if (!t) throw new DomainError("not_found", "Chamado não encontrado.");
  return t;
}

async function loadVisibleTicket(db: Db, actor: Actor, id: string) {
  const t = await loadTicket(db, id);
  authorize(actor, "ticket.view", { kind: "ticket", ownerUserId: t.ownerId });
  return t;
}

const createSchema = z.object({
  category: z.enum(
    ["platform", "technical", "affiliation", "library", "clubs", "seal", "courses", "partnership", "other"],
    { error: "Escolha a categoria." },
  ),
  subject: z
    .string()
    .trim()
    .min(5, "Descreva o assunto em pelo menos 5 caracteres.")
    .max(160, "Use no máximo 160 caracteres."),
  body: z
    .string()
    .trim()
    .min(10, "Conte um pouco mais (mínimo 10 caracteres).")
    .max(8000, "Use no máximo 8.000 caracteres."),
});

export async function createTicket(db: Db, actor: Actor, input: z.input<typeof createSchema>) {
  authorize(actor, "ticket.create");
  const data = parseInput(createSchema, input);
  const [recent] = await db
    .select({ n: count() })
    .from(tickets)
    .where(
      and(
        eq(tickets.ownerId, actor.userId!),
        sql`${tickets.createdAt} > ${new Date(Date.now() - HOUR).toISOString()}::timestamptz`,
      ),
    );
  if ((recent?.n ?? 0) >= LIMIT_PER_HOUR)
    throw new DomainError("rate_limit", "Você abriu muitos chamados na última hora. Tente mais tarde.");
  return db.transaction(async (tx) => {
    const [t] = await tx
      .insert(tickets)
      .values({ ownerId: actor.userId!, category: data.category, subject: data.subject })
      .returning();
    await tx.insert(ticketMessages).values({ ticketId: t!.id, authorId: actor.userId, body: data.body });
    await notify(
      tx,
      await platformTeamIds(tx, ["centauri_admin", "super_admin"]),
      {
        kind: "ticket.new",
        title: `Novo chamado ${ticketCode(t!.number)}: ${data.subject}`,
        link: `/suporte/${t!.id}`,
      },
      actor.userId,
    );
    return t!;
  });
}

export async function listMyTickets(db: Db, actor: Actor) {
  if (!actor.userId) return [];
  return db.select().from(tickets).where(eq(tickets.ownerId, actor.userId)).orderBy(desc(tickets.updatedAt));
}

export async function listTicketsForAdmin(
  db: Db,
  actor: Actor,
  f: { status?: TicketStatus | "active"; mine?: boolean } = {},
) {
  authorize(actor, "ticket.manage");
  const conds = [];
  if (f.status === "active") conds.push(inArray(tickets.status, ["open", "in_progress", "waiting_user"]));
  else if (f.status) conds.push(eq(tickets.status, f.status));
  if (f.mine) conds.push(eq(tickets.assignedTo, actor.userId!));
  return db
    .select({
      ticket: tickets,
      ownerName: profiles.displayName,
    })
    .from(tickets)
    .leftJoin(profiles, eq(profiles.id, tickets.ownerId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(
      asc(
        sql`case ${tickets.status} when 'open' then 0 when 'in_progress' then 1 when 'waiting_user' then 2 else 3 end`,
      ),
      desc(tickets.updatedAt),
    )
    .limit(300);
}

/** Chamado com histórico. Notas internas só para a equipe. */
export async function getTicket(db: Db, actor: Actor, id: string) {
  const t = await loadVisibleTicket(db, actor, id);
  const isTeam = can(actor, "ticket.manage");
  const [messages, attachments, owner, team] = await Promise.all([
    db
      .select({ message: ticketMessages, authorName: profiles.displayName })
      .from(ticketMessages)
      .leftJoin(profiles, eq(profiles.id, ticketMessages.authorId))
      .where(
        isTeam
          ? eq(ticketMessages.ticketId, t.id)
          : and(eq(ticketMessages.ticketId, t.id), eq(ticketMessages.internal, false)),
      )
      .orderBy(asc(ticketMessages.createdAt)),
    db
      .select()
      .from(ticketAttachments)
      .where(eq(ticketAttachments.ticketId, t.id))
      .orderBy(asc(ticketAttachments.createdAt)),
    db.select({ name: profiles.displayName }).from(profiles).where(eq(profiles.id, t.ownerId)).limit(1),
    isTeam
      ? db
          .selectDistinct({ id: platformRoles.userId, name: profiles.displayName })
          .from(platformRoles)
          .innerJoin(profiles, eq(profiles.id, platformRoles.userId))
          .where(inArray(platformRoles.role, ["centauri_admin", "super_admin"]))
      : Promise.resolve([]),
  ]);
  return {
    ticket: t,
    code: ticketCode(t.number),
    ownerName: owner[0]?.name ?? "—",
    messages,
    attachments,
    team,
    can: {
      manage: isTeam,
      reply: t.status !== "closed" && (isTeam || t.ownerId === actor.userId),
      attach: t.status !== "closed" && attachments.length < MAX_ATTACHMENTS,
    },
  };
}

const replySchema = z.object({
  ticketId: z.uuid(),
  body: z.string().trim().min(1, "Escreva a mensagem.").max(8000, "Use no máximo 8.000 caracteres."),
  internal: z.boolean().default(false),
});

export async function replyToTicket(db: Db, actor: Actor, input: z.input<typeof replySchema>) {
  const data = parseInput(replySchema, input);
  const t = await loadVisibleTicket(db, actor, data.ticketId);
  const isTeam = can(actor, "ticket.manage");
  if (t.status === "closed") throw new DomainError("closed", "Chamado encerrado. Abra um novo, se precisar.");
  if (data.internal && !isTeam) throw new DomainError("forbidden", "Só a equipe escreve notas internas.");
  const fromOwner = t.ownerId === actor.userId && !isTeam;
  await db.transaction(async (tx) => {
    await tx.insert(ticketMessages).values({
      ticketId: t.id,
      authorId: actor.userId,
      body: data.body,
      internal: data.internal,
    });
    // Resposta da equipe pede retorno; resposta de quem abriu reabre o atendimento.
    const nextStatus: TicketStatus | null = data.internal
      ? null
      : fromOwner
        ? t.status === "waiting_user" || t.status === "resolved"
          ? "in_progress"
          : null
        : "waiting_user";
    await tx
      .update(tickets)
      .set({
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(isTeam && !t.assignedTo ? { assignedTo: actor.userId } : {}),
        updatedAt: new Date(),
      })
      .where(eq(tickets.id, t.id));
    if (data.internal) return;
    if (fromOwner) {
      const team = t.assignedTo ? [t.assignedTo] : await platformTeamIds(tx, ["centauri_admin", "super_admin"]);
      await notify(
        tx,
        team,
        { kind: "ticket.reply", title: `Resposta no chamado ${ticketCode(t.number)}`, link: `/suporte/${t.id}` },
        actor.userId,
      );
    } else {
      await notify(
        tx,
        [t.ownerId],
        {
          kind: "ticket.reply",
          title: `A equipe respondeu o chamado ${ticketCode(t.number)}`,
          link: `/suporte/${t.id}`,
        },
        actor.userId,
      );
    }
  });
}

const manageSchema = z.object({
  ticketId: z.uuid(),
  status: z.enum(["open", "in_progress", "waiting_user", "resolved", "closed"]),
  assignedTo: z.union([z.uuid(), z.literal("")]).optional(),
  resolution: z.string().trim().max(4000, "Use no máximo 4.000 caracteres.").optional(),
});

/** Equipe muda situação, responsável e registra a resolução. */
export async function updateTicket(db: Db, actor: Actor, input: z.input<typeof manageSchema>) {
  authorize(actor, "ticket.manage");
  const data = parseInput(manageSchema, input);
  const t = await loadTicket(db, data.ticketId);
  if ((data.status === "resolved" || data.status === "closed") && !data.resolution && !t.resolution)
    throw new DomainError("resolution", "Registre como o chamado foi resolvido.");
  const assignedTo = data.assignedTo === undefined ? t.assignedTo : data.assignedTo || null;
  if (assignedTo && assignedTo !== t.assignedTo) {
    const [ok] = await db
      .select({ id: platformRoles.userId })
      .from(platformRoles)
      .where(and(eq(platformRoles.userId, assignedTo), inArray(platformRoles.role, ["centauri_admin", "super_admin"])))
      .limit(1);
    if (!ok) throw new DomainError("assignee", "O responsável precisa ser da administração Centauri.");
  }
  const resolved = data.status === "resolved" || data.status === "closed";
  await db.transaction(async (tx) => {
    await tx
      .update(tickets)
      .set({
        status: data.status,
        assignedTo,
        resolution: data.resolution || t.resolution,
        resolvedAt: resolved ? (t.resolvedAt ?? new Date()) : null,
      })
      .where(eq(tickets.id, t.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "ticket.update",
      targetType: "ticket",
      targetId: t.id,
      details: { from: t.status, to: data.status, assignedTo },
    });
    if (data.status !== t.status && resolved) {
      await notify(
        tx,
        [t.ownerId],
        {
          kind: "ticket.resolved",
          title: `Chamado ${ticketCode(t.number)} ${data.status === "resolved" ? "resolvido" : "encerrado"}`,
          body: data.resolution || t.resolution || undefined,
          link: `/suporte/${t.id}`,
        },
        actor.userId,
      );
    }
    if (assignedTo && assignedTo !== t.assignedTo) {
      await notify(
        tx,
        [assignedTo],
        {
          kind: "ticket.assigned",
          title: `Chamado ${ticketCode(t.number)} atribuído a você`,
          link: `/suporte/${t.id}`,
        },
        actor.userId,
      );
    }
  });
}

// ---------------------------------------------------------------------------
// Anexos: envio direto ao armazenamento, conferência no servidor.
// ---------------------------------------------------------------------------

const prepareSchema = z.object({
  ticketId: z.uuid(),
  fileName: z.string().trim().min(1).max(200),
  size: z.number().int().positive(),
});

function attachmentType(name: string) {
  const t = typeFromName(name);
  return t && t in ATTACHMENT_TYPES ? ATTACHMENT_TYPES[t as keyof typeof ATTACHMENT_TYPES] : null;
}

export async function prepareAttachment(
  db: Db,
  storage: FileStorage,
  actor: Actor,
  input: z.input<typeof prepareSchema>,
) {
  const data = parseInput(prepareSchema, input);
  const page = await getTicket(db, actor, data.ticketId);
  if (!page.can.reply) throw new DomainError("closed", "Chamado encerrado.");
  if (!page.can.attach) throw new DomainError("too_many", `Cada chamado aceita até ${MAX_ATTACHMENTS} anexos.`);
  if (!attachmentType(data.fileName)) throw new DomainError("type", "Anexe PDF ou imagem (PNG, JPG, WebP).");
  if (data.size > MAX_ATTACHMENT_BYTES) throw new DomainError("size", "O anexo passa de 10 MB.");
  const path = `${data.ticketId}/${randomUUID()}-${safeFileName(data.fileName)}`;
  const { signedUrl, token } = await storage.createUploadUrl(path);
  return { path, signedUrl, token };
}

const confirmSchema = z.object({
  ticketId: z.uuid(),
  path: z.string().max(400),
  originalName: z.string().trim().min(1).max(200),
});
const PATH_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,90}$/;

export async function confirmAttachment(
  db: Db,
  storage: FileStorage,
  actor: Actor,
  input: z.input<typeof confirmSchema>,
) {
  const data = parseInput(confirmSchema, input);
  const page = await getTicket(db, actor, data.ticketId);
  if (!page.can.reply) throw new DomainError("closed", "Chamado encerrado.");
  if (!PATH_PATTERN.test(data.path) || !data.path.startsWith(`${data.ticketId}/`))
    throw new DomainError("path", "Envio inválido.");
  const bytes = await storage.read(data.path);
  if (!bytes) throw new DomainError("missing", "O arquivo não chegou. Tente enviar de novo.");
  const type = attachmentType(data.path);
  const check = checkFile(data.path, bytes);
  if (!type || !check.ok || bytes.length > MAX_ATTACHMENT_BYTES) {
    await storage.remove([data.path]);
    throw new DomainError("invalid_file", check.ok ? "Anexo não aceito." : check.reason);
  }
  await db.insert(ticketAttachments).values({
    ticketId: data.ticketId,
    storagePath: data.path,
    originalName: data.originalName,
    fileType: type,
    sizeBytes: bytes.length,
    uploadedBy: actor.userId,
  });
}

/** Link temporário (60 s) para um anexo, conferindo quem pode ver o chamado. */
export async function attachmentLink(db: Db, storage: FileStorage, actor: Actor, attachmentId: string) {
  if (!z.uuid().safeParse(attachmentId).success) throw new DomainError("not_found", "Anexo não encontrado.");
  const [a] = await db.select().from(ticketAttachments).where(eq(ticketAttachments.id, attachmentId)).limit(1);
  if (!a) throw new DomainError("not_found", "Anexo não encontrado.");
  await loadVisibleTicket(db, actor, a.ticketId);
  return storage.downloadUrl(a.storagePath, { expiresIn: 60, fileName: a.originalName });
}

export async function openTicketCount(db: Db, actor: Actor) {
  if (!can(actor, "ticket.manage")) return 0;
  const [row] = await db.select({ n: count() }).from(tickets).where(eq(tickets.status, "open"));
  return row?.n ?? 0;
}
