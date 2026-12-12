import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, gt, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { FileStorage } from "@/adapters/storage/types";
import type { Db } from "@/lib/db";
import {
  authUsers,
  ORGANIZATION_REQUEST_KINDS,
  ORGANIZATION_REQUEST_STATUSES,
  organizationRequestFiles,
  organizationRequestHistory,
  organizationRequests,
  organizations,
  profiles,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { checkFile, safeFileName, typeFromName } from "@/modules/library";
import { notify, platformTeamIds } from "@/modules/notifications";
import {
  discardOrganizationLogo,
  insertApprovedOrganization,
  storeOrganizationLogo,
  type LogoUpload,
} from "@/modules/organizations";
import { authorize, can, type Actor } from "@/modules/permissions";

/**
 * Solicitações de organizações (D-043).
 *
 * Clubes, equipes, grupos e escolas não se cadastram sozinhos: quem quer entrar
 * manda um pedido de contato pela página pública; o Clube Centauri gera um link
 * de formulário e envia ao responsável; o responsável (com conta 18+) preenche;
 * a administração analisa e aprova (cria a organização e vincula o responsável
 * como administrador) ou recusa. Vínculo com organização não dá assinatura.
 */

export type RequestKind = (typeof ORGANIZATION_REQUEST_KINDS)[number];
export type RequestStatus = (typeof ORGANIZATION_REQUEST_STATUSES)[number];

export const REQUEST_KIND_LABELS: Record<RequestKind, string> = {
  astronomy_club: "Clube de astronomia",
  science_club: "Clube de ciências",
  rocket_team: "Equipe de foguetes",
  robotics_team: "Equipe de robótica",
  study_group: "Grupo de estudos",
  school: "Escola",
  other: "Outra organização científica",
};

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  awaiting_form: "Aguardando preenchimento",
  received: "Recebida",
  in_review: "Em análise",
  changes_requested: "Aguardando ajustes",
  approved: "Aprovada",
  rejected: "Recusada",
};

export const REQUEST_EVENT_LABELS = {
  contact: "Pedido de contato recebido",
  link_created: "Link do formulário gerado",
  submitted: "Formulário enviado",
  in_review: "Análise iniciada",
  changes_requested: "Ajustes pedidos",
  note: "Observação interna",
  approved: "Aprovada",
  rejected: "Recusada",
} as const;

/** Tipo de organização criado na aprovação. */
const ORG_TYPE_BY_KIND = {
  astronomy_club: "club",
  science_club: "club",
  rocket_team: "team",
  robotics_team: "team",
  study_group: "study_group",
  school: "school",
  other: "independent_group",
} as const satisfies Record<RequestKind, string>;

export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const; // prettier-ignore

export const SCIENCE_AREAS = [
  "Astronomia",
  "Astronáutica e foguetes",
  "Robótica",
  "Física",
  "Química",
  "Biologia",
  "Matemática",
  "Geociências",
  "Meio ambiente",
  "Tecnologia e programação",
  "Divulgação científica",
  "Outras áreas",
] as const;

/** Validade do link do formulário. */
export const FORM_LINK_DAYS = 30;
/** Pedidos de contato por IP por hora. */
export const CONTACT_LIMIT_PER_HOUR = 3;
export const MAX_REQUEST_FILES = 5;
export const MAX_REQUEST_FILE_BYTES = 10 * 1024 * 1024;
export const REQUEST_FILE_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp";
const FILE_TYPES = { pdf: "pdf", png: "png", jpeg: "jpeg", webp: "webp" } as const;
const DAY = 86_400_000;

const EDITABLE: RequestStatus[] = ["awaiting_form", "changes_requested"];
const OPEN: RequestStatus[] = ["awaiting_form", "received", "in_review", "changes_requested"];

export function hashFormToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Hash do IP para o limite de pedidos (o IP em si não é guardado). */
export function hashContactIp(ip: string): string {
  return createHash("sha256").update(`org-contact:${ip.trim()}`).digest("hex");
}

export function formPath(token: string) {
  return `/cadastrar-organizacao/formulario/${token}`;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${max.toLocaleString("pt-BR")} caracteres.`)
    .optional()
    .transform((v) => v || null);

const requiredText = (min: number, max: number, msg: string) =>
  z
    .string()
    .trim()
    .min(min, msg)
    .max(max, `Use no máximo ${max.toLocaleString("pt-BR")} caracteres.`);

async function adminIds(db: Db) {
  return platformTeamIds(db, ["centauri_admin", "super_admin"]);
}

async function addHistory(
  db: Db,
  requestId: string,
  event: keyof typeof REQUEST_EVENT_LABELS,
  actorId: string | null,
  note?: string | null,
) {
  await db.insert(organizationRequestHistory).values({ requestId, event, actorId, note: note ?? null });
}

// ---------------------------------------------------------------------------
// Pedido de contato (página pública)
// ---------------------------------------------------------------------------

const contactSchema = z.object({
  contactName: requiredText(2, 120, "Informe seu nome."),
  contactEmail: z.email("Informe um e-mail válido.").max(254),
  orgName: requiredText(3, 160, "Informe o nome da organização."),
  city: optionalText(120),
  state: z
    .enum(UFS, { error: "Escolha o estado." })
    .optional()
    .or(z.literal("").transform(() => undefined)),
  contactMessage: optionalText(1000),
  /** Campo-armadilha: pessoas não veem; robôs costumam preencher. */
  trap: z.string().max(200).optional(),
});

/**
 * Registra um pedido de contato. Não cria organização nem conta. Limite de
 * {@link CONTACT_LIMIT_PER_HOUR} pedidos por hora por IP (guardado só como hash).
 * Devolve `false` quando o envio foi descartado silenciosamente (campo-armadilha).
 */
export async function submitContact(
  db: Db,
  actor: Actor,
  input: z.input<typeof contactSchema>,
  opts: { ip: string | null; now?: Date },
): Promise<boolean> {
  authorize(actor, "organization_request.contact");
  const data = parseInput(contactSchema, input);
  if (data.trap) return false;
  const now = opts.now ?? new Date();
  const ipHash = opts.ip ? hashContactIp(opts.ip) : null;
  if (ipHash) {
    const [recent] = await db
      .select({ n: count() })
      .from(organizationRequests)
      .where(
        and(
          eq(organizationRequests.contactIpHash, ipHash),
          gt(organizationRequests.createdAt, new Date(now.getTime() - 3_600_000)),
        ),
      );
    if ((recent?.n ?? 0) >= CONTACT_LIMIT_PER_HOUR) {
      throw new DomainError("rate_limited", "Muitos pedidos enviados daqui. Tente de novo em uma hora.");
    }
  }
  await db.transaction(async (tx) => {
    const [r] = await tx
      .insert(organizationRequests)
      .values({
        status: "awaiting_form",
        contactName: data.contactName,
        contactEmail: data.contactEmail,
        contactMessage: data.contactMessage,
        contactIpHash: ipHash,
        orgName: data.orgName,
        city: data.city,
        state: data.state ?? null,
        createdBy: actor.userId,
      })
      .returning({ id: organizationRequests.id });
    await addHistory(tx, r!.id, "contact", actor.userId);
    await notify(tx, await adminIds(tx), {
      kind: "organization_request.contact",
      title: `Pedido de cadastro de organização: ${data.orgName}`,
      link: `/admin/organizacoes/solicitacoes/${r!.id}`,
    });
  });
  return true;
}

// ---------------------------------------------------------------------------
// Link do formulário (administração)
// ---------------------------------------------------------------------------

const linkSchema = z.union([
  z.object({ requestId: z.uuid() }),
  z.object({
    orgName: requiredText(3, 160, "Informe o nome da organização."),
    contactName: optionalText(120),
    contactEmail: z
      .email("Informe um e-mail válido.")
      .max(254)
      .optional()
      .or(z.literal("").transform(() => undefined)),
  }),
]);

/**
 * Gera (ou troca) o link do formulário. O link aparece uma única vez para quem
 * gerou; o banco guarda só o hash. Vale {@link FORM_LINK_DAYS} dias.
 */
export async function createFormLink(db: Db, actor: Actor, input: z.input<typeof linkSchema>, now = new Date()) {
  authorize(actor, "organization_request.review");
  const data = parseInput(linkSchema, input);
  const token = randomBytes(24).toString("base64url");
  const values = {
    formTokenHash: hashFormToken(token),
    formTokenExpiresAt: new Date(now.getTime() + FORM_LINK_DAYS * DAY),
  };
  return db.transaction(async (tx) => {
    let requestId: string;
    if ("requestId" in data) {
      const [r] = await tx
        .update(organizationRequests)
        .set(values)
        .where(and(eq(organizationRequests.id, data.requestId), inArray(organizationRequests.status, EDITABLE)))
        .returning({ id: organizationRequests.id });
      if (!r)
        throw new DomainError("state", "Só dá para gerar link para solicitação aguardando preenchimento ou ajustes.");
      requestId = r.id;
    } else {
      const [r] = await tx
        .insert(organizationRequests)
        .values({
          ...values,
          orgName: data.orgName,
          contactName: data.contactName,
          contactEmail: data.contactEmail ?? null,
          createdBy: actor.userId,
        })
        .returning({ id: organizationRequests.id });
      requestId = r!.id;
    }
    await addHistory(tx, requestId, "link_created", actor.userId);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "organization_request.link",
      targetType: "organization_request",
      targetId: requestId,
    });
    return { requestId, token, path: formPath(token), expiresAt: values.formTokenExpiresAt };
  });
}

// ---------------------------------------------------------------------------
// Formulário (responsável)
// ---------------------------------------------------------------------------

async function requestByToken(db: Db, token: string, now: Date) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [r] = await db
    .select()
    .from(organizationRequests)
    .where(eq(organizationRequests.formTokenHash, hashFormToken(token)))
    .limit(1);
  if (!r || !r.formTokenExpiresAt || r.formTokenExpiresAt <= now) return null;
  return r;
}

/**
 * Link enviado pelo Clube: liga a solicitação à conta que abriu primeiro. Depois
 * disso, a pessoa continua pela página da própria solicitação.
 */
export async function claimFormLink(
  db: Db,
  actor: Actor,
  token: string,
  now = new Date(),
): Promise<{ state: "invalid" } | { state: "taken" } | { state: "ok"; requestId: string }> {
  authorize(actor, "organization_request.submit");
  const r = await requestByToken(db, token, now);
  if (!r) return { state: "invalid" };
  if (r.leaderUserId && r.leaderUserId !== actor.userId) return { state: "taken" };
  // Solicitação já decidida não aceita um novo responsável.
  if (!r.leaderUserId && !EDITABLE.includes(r.status)) return { state: "invalid" };
  if (!r.leaderUserId) {
    const [claimed] = await db
      .update(organizationRequests)
      .set({ leaderUserId: actor.userId })
      .where(and(eq(organizationRequests.id, r.id), sql`${organizationRequests.leaderUserId} is null`))
      .returning({ id: organizationRequests.id });
    if (!claimed) return { state: "taken" };
  }
  return { state: "ok", requestId: r.id };
}

export type FormAccess =
  | { state: "invalid" }
  | { state: "closed"; status: RequestStatus; orgName: string }
  | {
      state: "open";
      request: typeof organizationRequests.$inferSelect;
      files: { id: string; originalName: string; sizeBytes: number }[];
    };

/** Formulário da própria solicitação: só o líder ligado a ela abre (outros veem "não encontrado"). */
export async function getFormAccess(db: Db, actor: Actor, requestId: string): Promise<FormAccess> {
  authorize(actor, "organization_request.submit");
  if (!z.uuid().safeParse(requestId).success) return { state: "invalid" };
  const [r] = await db.select().from(organizationRequests).where(eq(organizationRequests.id, requestId)).limit(1);
  if (!r || r.leaderUserId !== actor.userId) return { state: "invalid" };
  if (!EDITABLE.includes(r.status)) return { state: "closed", status: r.status, orgName: r.orgName };
  const files = await db
    .select({
      id: organizationRequestFiles.id,
      originalName: organizationRequestFiles.originalName,
      sizeBytes: organizationRequestFiles.sizeBytes,
    })
    .from(organizationRequestFiles)
    .where(eq(organizationRequestFiles.requestId, r.id))
    .orderBy(asc(organizationRequestFiles.createdAt));
  return { state: "open", request: r, files };
}

async function editableRequest(db: Db, actor: Actor, requestId: string) {
  const access = await getFormAccess(db, actor, requestId);
  if (access.state === "invalid") throw new DomainError("not_found", "Solicitação não encontrada.");
  if (access.state === "closed") throw new DomainError("closed", "Este formulário já foi enviado.");
  return access;
}

const today = () => new Date().toISOString().slice(0, 10);

const formSchema = z.object({
  orgName: requiredText(3, 160, "Informe o nome da organização."),
  kind: z.enum(ORGANIZATION_REQUEST_KINDS, { error: "Escolha a categoria." }),
  linkedInstitution: optionalText(160),
  city: requiredText(2, 120, "Informe a cidade."),
  state: z.enum(UFS, { error: "Escolha o estado." }),
  website: z
    .url({ protocol: /^https?$/, error: "Informe um endereço começando com https://" })
    .max(300)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  socialLinks: optionalText(500),
  leaderFullName: requiredText(5, 160, "Informe o nome completo."),
  leaderEmail: z.email("Informe um e-mail válido.").max(254),
  leaderPhone: z
    .string()
    .trim()
    .regex(/^[0-9()+\-.\s]{8,30}$/, "Informe um telefone com DDD."),
  leaderRole: requiredText(2, 120, "Informe o cargo ou função."),
  leaderRelationship: optionalText(120),
  scienceAreas: z
    .array(z.enum(SCIENCE_AREAS))
    .min(1, "Escolha pelo menos uma área.")
    .max(12)
    .transform((a) => [...new Set(a)]),
  description: requiredText(30, 3000, "Descreva as atividades em pelo menos 30 caracteres."),
  foundedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
    .refine((d) => d >= "1900-01-01" && d <= today(), "Data inválida.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  approxMembers: z.coerce
    .number({ error: "Informe um número." })
    .int("Informe um número inteiro.")
    .min(1, "Informe pelo menos 1.")
    .max(100000)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  projects: optionalText(3000),
  competitions: optionalText(2000),
  confirm: z.literal(true, { error: "Confirme que as informações são verdadeiras." }),
});

/** Envio do formulário: a solicitação passa para "Recebida" e a administração é avisada. */
export async function submitForm(
  db: Db,
  actor: Actor,
  requestId: string,
  input: z.input<typeof formSchema>,
  now = new Date(),
) {
  const { request } = await editableRequest(db, actor, requestId);
  const data = parseInput(formSchema, input);
  await db.transaction(async (tx) => {
    const [r] = await tx
      .update(organizationRequests)
      .set({
        orgName: data.orgName,
        kind: data.kind,
        linkedInstitution: data.linkedInstitution,
        city: data.city,
        state: data.state,
        website: data.website ?? null,
        socialLinks: data.socialLinks,
        leaderUserId: actor.userId,
        leaderFullName: data.leaderFullName,
        leaderEmail: data.leaderEmail,
        leaderPhone: data.leaderPhone,
        leaderRole: data.leaderRole,
        leaderRelationship: data.leaderRelationship,
        scienceAreas: data.scienceAreas,
        description: data.description,
        foundedOn: data.foundedOn ?? null,
        approxMembers: data.approxMembers ?? null,
        projects: data.projects,
        competitions: data.competitions,
        status: "received",
        submittedAt: now,
      })
      .where(and(eq(organizationRequests.id, request.id), inArray(organizationRequests.status, EDITABLE)))
      .returning({ id: organizationRequests.id });
    if (!r) throw new DomainError("closed", "Este formulário já foi enviado.");
    await addHistory(tx, request.id, "submitted", actor.userId);
    await notify(tx, await adminIds(tx), {
      kind: "organization_request.submitted",
      title: `Formulário recebido: ${data.orgName}`,
      link: `/admin/organizacoes/solicitacoes/${request.id}`,
    });
  });
  return { requestId: request.id };
}

// ---------------------------------------------------------------------------
// Arquivos opcionais (imagens ou PDF, privados)
// ---------------------------------------------------------------------------

function requestFileType(name: string) {
  const t = typeFromName(name);
  return t && t in FILE_TYPES ? FILE_TYPES[t as keyof typeof FILE_TYPES] : null;
}

const prepareSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  size: z.number().int().positive(),
});

export async function prepareRequestFile(
  db: Db,
  storage: FileStorage,
  actor: Actor,
  requestId: string,
  input: z.input<typeof prepareSchema>,
) {
  const { request, files } = await editableRequest(db, actor, requestId);
  const data = parseInput(prepareSchema, input);
  if (files.length >= MAX_REQUEST_FILES)
    throw new DomainError("too_many", `Envie no máximo ${MAX_REQUEST_FILES} arquivos.`);
  if (!requestFileType(data.fileName)) throw new DomainError("type", "Envie PDF ou imagem (PNG, JPG, WebP).");
  if (data.size > MAX_REQUEST_FILE_BYTES) throw new DomainError("size", "O arquivo passa de 10 MB.");
  const path = `${request.id}/${randomUUID()}-${safeFileName(data.fileName)}`;
  const { signedUrl } = await storage.createUploadUrl(path);
  return { path, signedUrl };
}

const confirmSchema = z.object({
  path: z.string().max(400),
  originalName: z.string().trim().min(1).max(200),
});
const PATH_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,90}$/;

export async function confirmRequestFile(
  db: Db,
  storage: FileStorage,
  actor: Actor,
  requestId: string,
  input: z.input<typeof confirmSchema>,
) {
  const { request, files } = await editableRequest(db, actor, requestId);
  const data = parseInput(confirmSchema, input);
  if (!PATH_PATTERN.test(data.path) || !data.path.startsWith(`${request.id}/`))
    throw new DomainError("path", "Envio inválido.");
  const bytes = await storage.read(data.path);
  if (!bytes) throw new DomainError("missing", "O arquivo não chegou. Tente enviar de novo.");
  const type = requestFileType(data.path);
  const check = checkFile(data.path, bytes);
  if (!type || !check.ok || bytes.length > MAX_REQUEST_FILE_BYTES || files.length >= MAX_REQUEST_FILES) {
    await storage.remove([data.path]);
    throw new DomainError("invalid_file", check.ok ? "Arquivo não aceito." : check.reason);
  }
  await db.insert(organizationRequestFiles).values({
    requestId: request.id,
    storagePath: data.path,
    originalName: data.originalName,
    fileType: type,
    sizeBytes: bytes.length,
    uploadedBy: actor.userId,
  });
}

/** O responsável tira um arquivo enquanto o formulário está aberto. */
export async function removeRequestFile(db: Db, storage: FileStorage, actor: Actor, requestId: string, fileId: string) {
  const { request } = await editableRequest(db, actor, requestId);
  if (!z.uuid().safeParse(fileId).success) throw new DomainError("not_found", "Arquivo não encontrado.");
  const [f] = await db
    .delete(organizationRequestFiles)
    .where(and(eq(organizationRequestFiles.id, fileId), eq(organizationRequestFiles.requestId, request.id)))
    .returning({ path: organizationRequestFiles.storagePath });
  if (!f) throw new DomainError("not_found", "Arquivo não encontrado.");
  await storage.remove([f.path]).catch((e) => console.error("Falha ao apagar arquivo da solicitação", e));
}

/**
 * Logo da organização na solicitação (D-044): conferido e guardado já no bucket
 * `logos`; na aprovação passa a ser o logo da página pública.
 */
export async function setRequestLogo(db: Db, actor: Actor, requestId: string, upload: LogoUpload) {
  const { request } = await editableRequest(db, actor, requestId);
  const path = await storeOrganizationLogo(upload);
  try {
    await db.update(organizationRequests).set({ logoPath: path }).where(eq(organizationRequests.id, request.id));
  } catch (e) {
    await discardOrganizationLogo(upload.storage, path);
    throw e;
  }
  await discardOrganizationLogo(upload.storage, request.logoPath);
}

export async function removeRequestLogo(db: Db, storage: FileStorage | null, actor: Actor, requestId: string) {
  const { request } = await editableRequest(db, actor, requestId);
  if (!request.logoPath) return;
  await db.update(organizationRequests).set({ logoPath: null }).where(eq(organizationRequests.id, request.id));
  await discardOrganizationLogo(storage, request.logoPath);
}

/** Caminho do logo de uma solicitação para o próprio líder ou a administração. */
export async function requestLogoPath(db: Db, actor: Actor, requestId: string) {
  if (!actor.userId || !z.uuid().safeParse(requestId).success) return null;
  const [r] = await db
    .select({ logoPath: organizationRequests.logoPath, leaderUserId: organizationRequests.leaderUserId })
    .from(organizationRequests)
    .where(eq(organizationRequests.id, requestId))
    .limit(1);
  if (!r?.logoPath) return null;
  if (r.leaderUserId !== actor.userId && !can(actor, "organization_request.review")) return null;
  return r.logoPath;
}

/** Link temporário (60 s) de um arquivo: só a administração Centauri. */
export async function requestFileLink(db: Db, storage: FileStorage, actor: Actor, fileId: string) {
  authorize(actor, "organization_request.review");
  if (!z.uuid().safeParse(fileId).success) throw new DomainError("not_found", "Arquivo não encontrado.");
  const [f] = await db.select().from(organizationRequestFiles).where(eq(organizationRequestFiles.id, fileId)).limit(1);
  if (!f) throw new DomainError("not_found", "Arquivo não encontrado.");
  return storage.downloadUrl(f.storagePath, { expiresIn: 60, fileName: f.originalName });
}

// ---------------------------------------------------------------------------
// Painel da administração
// ---------------------------------------------------------------------------

const filterSchema = z.object({
  q: z.string().trim().max(100).optional().default(""),
  kind: z.enum(ORGANIZATION_REQUEST_KINDS).optional().catch(undefined),
  state: z.enum(UFS).optional().catch(undefined),
  status: z
    .enum([...ORGANIZATION_REQUEST_STATUSES, "open"])
    .optional()
    .catch(undefined),
});

/** Lista para o painel, com busca por nome, cidade ou responsável e filtros. */
export async function listRequests(db: Db, actor: Actor, input: z.input<typeof filterSchema> = {}) {
  authorize(actor, "organization_request.review");
  const f = filterSchema.parse(input);
  const where: SQL[] = [];
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push(
      or(
        ilike(organizationRequests.orgName, like),
        ilike(organizationRequests.city, like),
        ilike(organizationRequests.leaderFullName, like),
        ilike(organizationRequests.contactName, like),
      )!,
    );
  }
  if (f.kind) where.push(eq(organizationRequests.kind, f.kind));
  if (f.state) where.push(eq(organizationRequests.state, f.state));
  if (f.status === "open") where.push(inArray(organizationRequests.status, OPEN));
  else if (f.status) where.push(eq(organizationRequests.status, f.status));
  return db
    .select({
      id: organizationRequests.id,
      orgName: organizationRequests.orgName,
      kind: organizationRequests.kind,
      city: organizationRequests.city,
      state: organizationRequests.state,
      status: organizationRequests.status,
      leaderFullName: organizationRequests.leaderFullName,
      contactName: organizationRequests.contactName,
      submittedAt: organizationRequests.submittedAt,
      createdAt: organizationRequests.createdAt,
      updatedAt: organizationRequests.updatedAt,
    })
    .from(organizationRequests)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(organizationRequests.updatedAt))
    .limit(200);
}

/** Contagem das solicitações que pedem ação (recebidas ou em análise). */
export async function pendingRequestCount(db: Db, actor: Actor) {
  authorize(actor, "organization_request.review");
  const [r] = await db
    .select({ n: count() })
    .from(organizationRequests)
    .where(inArray(organizationRequests.status, ["received", "in_review"]));
  return r?.n ?? 0;
}

/** Ficha completa: só a administração (inclui telefone e e-mail do responsável). */
export async function getRequestForAdmin(db: Db, actor: Actor, id: string) {
  authorize(actor, "organization_request.review");
  if (!z.uuid().safeParse(id).success) return null;
  const reviewer = alias(profiles, "reviewer");
  const [row] = await db
    .select({
      request: organizationRequests,
      leaderAccountName: profiles.displayName,
      leaderAccountEmail: authUsers.email,
      reviewerName: reviewer.displayName,
      organizationSlug: organizations.slug,
    })
    .from(organizationRequests)
    .leftJoin(profiles, eq(profiles.id, organizationRequests.leaderUserId))
    .leftJoin(authUsers, eq(authUsers.id, organizationRequests.leaderUserId))
    .leftJoin(reviewer, eq(reviewer.id, organizationRequests.reviewedBy))
    .leftJoin(organizations, eq(organizations.id, organizationRequests.organizationId))
    .where(eq(organizationRequests.id, id))
    .limit(1);
  if (!row) return null;
  const actorProfile = alias(profiles, "actor_profile");
  const [files, history] = await Promise.all([
    db
      .select()
      .from(organizationRequestFiles)
      .where(eq(organizationRequestFiles.requestId, id))
      .orderBy(asc(organizationRequestFiles.createdAt)),
    db
      .select({
        id: organizationRequestHistory.id,
        event: organizationRequestHistory.event,
        note: organizationRequestHistory.note,
        occurredAt: organizationRequestHistory.occurredAt,
        actorName: actorProfile.displayName,
      })
      .from(organizationRequestHistory)
      .leftJoin(actorProfile, eq(actorProfile.id, organizationRequestHistory.actorId))
      .where(eq(organizationRequestHistory.requestId, id))
      .orderBy(asc(organizationRequestHistory.occurredAt), asc(organizationRequestHistory.id)),
  ]);
  return { ...row, files, history };
}

const idSchema = z.object({ requestId: z.uuid() });
const noteSchema = idSchema.extend({ note: optionalText(1000) });

async function transition(
  db: Db,
  requestId: string,
  from: RequestStatus[],
  set: Partial<typeof organizationRequests.$inferInsert>,
  wrongState: string,
) {
  const [r] = await db
    .update(organizationRequests)
    .set(set)
    .where(and(eq(organizationRequests.id, requestId), inArray(organizationRequests.status, from)))
    .returning();
  if (!r) throw new DomainError("state", wrongState);
  return r;
}

/** Recebida → Em análise. */
export async function startReview(db: Db, actor: Actor, input: z.input<typeof idSchema>) {
  authorize(actor, "organization_request.review");
  const { requestId } = parseInput(idSchema, input);
  await db.transaction(async (tx) => {
    await transition(
      tx,
      requestId,
      ["received"],
      { status: "in_review" },
      "Só solicitações recebidas entram em análise.",
    );
    await addHistory(tx, requestId, "in_review", actor.userId);
  });
}

const changesSchema = idSchema.extend({
  message: requiredText(10, 1000, "Explique o que precisa ser ajustado (pelo menos 10 caracteres)."),
});

/** Pede ajustes ao responsável; o mesmo link volta a aceitar edição enquanto valer. */
export async function requestChanges(db: Db, actor: Actor, input: z.input<typeof changesSchema>) {
  authorize(actor, "organization_request.review");
  const data = parseInput(changesSchema, input);
  await db.transaction(async (tx) => {
    const r = await transition(
      tx,
      data.requestId,
      ["received", "in_review"],
      { status: "changes_requested", changesMessage: data.message },
      "Só dá para pedir ajustes de solicitação recebida ou em análise.",
    );
    await addHistory(tx, r.id, "changes_requested", actor.userId, data.message);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "organization_request.changes",
      targetType: "organization_request",
      targetId: r.id,
    });
    await notify(tx, [r.leaderUserId], {
      kind: "organization_request.changes",
      title: `Ajustes pedidos no cadastro de ${r.orgName}`,
      body: data.message,
      link: "/organizacoes/minhas",
    });
  });
}

const notesSchema = idSchema.extend({ notes: optionalText(4000) });

/** Observações internas (o responsável não vê). */
export async function saveAdminNotes(db: Db, actor: Actor, input: z.input<typeof notesSchema>) {
  authorize(actor, "organization_request.review");
  const data = parseInput(notesSchema, input);
  await db.transaction(async (tx) => {
    const [r] = await tx
      .update(organizationRequests)
      .set({ adminNotes: data.notes })
      .where(eq(organizationRequests.id, data.requestId))
      .returning({ id: organizationRequests.id });
    if (!r) throw new DomainError("not_found", "Solicitação não encontrada.");
    await addHistory(tx, r.id, "note", actor.userId);
  });
}

/** Recusa. A solicitação e o histórico ficam guardados. */
export async function rejectRequest(db: Db, actor: Actor, input: z.input<typeof noteSchema>, now = new Date()) {
  authorize(actor, "organization_request.review");
  const data = parseInput(noteSchema, input);
  await db.transaction(async (tx) => {
    const r = await transition(
      tx,
      data.requestId,
      OPEN,
      { status: "rejected", decisionNote: data.note, reviewedBy: actor.userId, reviewedAt: now },
      "Esta solicitação já foi decidida.",
    );
    await addHistory(tx, r.id, "rejected", actor.userId, data.note);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "organization_request.reject",
      targetType: "organization_request",
      targetId: r.id,
    });
    await notify(tx, [r.leaderUserId], {
      kind: "organization_request.rejected",
      title: `Cadastro de ${r.orgName} não aprovado`,
      body: data.note ?? undefined,
      link: "/cadastrar-organizacao",
    });
  });
}

/**
 * Aprova: cria a organização (ativa) e vincula o responsável como administrador,
 * tudo na mesma transação. Não cria assinatura nem filiação.
 */
export async function approveRequest(db: Db, actor: Actor, input: z.input<typeof noteSchema>, now = new Date()) {
  authorize(actor, "organization_request.review");
  const data = parseInput(noteSchema, input);
  return db.transaction(async (tx) => {
    const r = await transition(
      tx,
      data.requestId,
      ["received", "in_review"],
      { status: "in_review" },
      "Só dá para aprovar solicitação recebida ou em análise.",
    );
    if (!r.leaderUserId || !r.kind) throw new DomainError("incomplete", "O formulário não foi preenchido.");
    const org = await insertApprovedOrganization(tx, {
      actorId: actor.userId!,
      type: ORG_TYPE_BY_KIND[r.kind],
      name: r.orgName,
      description: r.description,
      area: REQUEST_KIND_LABELS[r.kind],
      leaderId: r.leaderUserId,
      logoPath: r.logoPath,
      website: r.website,
      socialLinks: r.socialLinks,
      foundedOn: r.foundedOn,
      city: r.city,
      state: r.state,
    });
    await tx
      .update(organizationRequests)
      .set({
        status: "approved",
        organizationId: org.id,
        decisionNote: data.note,
        reviewedBy: actor.userId,
        reviewedAt: now,
      })
      .where(eq(organizationRequests.id, r.id));
    await addHistory(tx, r.id, "approved", actor.userId, data.note);
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "organization_request.approve",
      targetType: "organization_request",
      targetId: r.id,
      organizationId: org.id,
    });
    await notify(tx, [r.leaderUserId], {
      kind: "organization_request.approved",
      title: `${r.orgName} foi aprovada na Comunidade Centauri`,
      body: "Você é o administrador da organização e já pode convidar integrantes.",
      link: `/o/${org.slug}`,
    });
    return org;
  });
}

/** Solicitações da própria conta (para a página da conta). Sem dados internos. */
export async function myRequests(db: Db, actor: Actor) {
  if (!actor.userId) return [];
  return db
    .select({
      id: organizationRequests.id,
      orgName: organizationRequests.orgName,
      status: organizationRequests.status,
      changesMessage: organizationRequests.changesMessage,
      decisionNote: organizationRequests.decisionNote,
      updatedAt: organizationRequests.updatedAt,
    })
    .from(organizationRequests)
    .where(eq(organizationRequests.leaderUserId, actor.userId))
    .orderBy(desc(organizationRequests.updatedAt))
    .limit(20);
}
