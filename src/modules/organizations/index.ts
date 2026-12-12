import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { FileStorage } from "@/adapters/storage/types";
import type { Db } from "@/lib/db";
import { invitations, memberships, organizations, profiles } from "@/lib/db/schema";
import { DomainError, ValidationError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { mergeFlags, organizationAffiliationFlags } from "@/modules/affiliations";
import { recordAudit } from "@/modules/audit";
import { notify, platformTeamIds } from "@/modules/notifications";
import {
  authorize,
  can,
  decide,
  rolesInOrganization,
  type Actor,
  type OrganizationRef,
  type OrganizationRole,
  type OrganizationType,
} from "@/modules/permissions";
import { checkLogo, LOGO_TYPES, logoPathFor, stripLogoMetadata } from "./logo";

export * from "./logo";

// ---------------------------------------------------------------------------
// Hierarquia
// ---------------------------------------------------------------------------

/**
 * Ancestrais (mãe, avó...) de cada organização pedida. A hierarquia tem no máximo
 * 3 níveis (garantido por gatilho no banco).
 */
export async function loadAncestors(db: Db, organizationIds: readonly string[]): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (organizationIds.length === 0) return result;
  const ids = sql.join(
    organizationIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const rows = await db.execute<{ origin: string; ancestor: string; depth: number }>(sql`
    with recursive chain (origin, id, parent_id, depth) as (
      select o.id, o.id, o.parent_id, 0 from public.organizations o where o.id in (${ids})
      union all
      select c.origin, p.id, p.parent_id, c.depth + 1
      from chain c join public.organizations p on p.id = c.parent_id
      where c.depth < 10
    )
    select origin, id as ancestor, depth from chain where depth > 0 order by origin, depth
  `);
  for (const id of organizationIds) result.set(id, []);
  for (const row of rows) result.get(row.origin)?.push(row.ancestor);
  return result;
}

/** Referência de organização usada pela camada de permissões. */
export async function loadOrganizationRef(db: Db, organizationId: string): Promise<OrganizationRef | null> {
  const [row] = await db
    .select({ id: organizations.id, type: organizations.type })
    .from(organizations)
    .where(and(eq(organizations.id, organizationId), isNull(organizations.deletedAt)))
    .limit(1);
  if (!row) return null;
  const ancestors = await loadAncestors(db, [row.id]);
  const ancestorIds = ancestors.get(row.id) ?? [];
  // Filiação da própria organização ou de uma acima (o clube herda a da escola).
  const chain = [row.id, ...ancestorIds];
  const flags = mergeFlags(await organizationAffiliationFlags(db, chain), chain);
  return {
    id: row.id,
    type: row.type,
    ancestorIds,
    hasActiveAffiliation: flags.active,
    privateForums: flags.privateForums,
  };
}

async function requireOrganizationRef(db: Db, id: string): Promise<OrganizationRef> {
  const ref = await loadOrganizationRef(db, id);
  if (!ref) throw new DomainError("not_found", "Organização não encontrada.");
  return ref;
}

// ---------------------------------------------------------------------------
// Rótulos e regras de papéis
// ---------------------------------------------------------------------------

export const ORGANIZATION_TYPE_LABELS: Record<OrganizationType, string> = {
  school: "Escola",
  club: "Clube",
  independent_group: "Grupo independente",
  team: "Equipe",
  study_group: "Grupo de estudo",
  superclub: "Superclube",
};

export const ROLE_LABELS: Record<OrganizationRole, string> = {
  institutional_admin: "Administrador institucional",
  club_coordinator: "Coordenador",
  group_admin: "Administrador do grupo",
  teacher: "Professor ou orientador",
  member: "Participante",
};

/** Papéis possíveis em cada tipo de organização (proposta D-015). */
export const ROLES_BY_TYPE: Record<OrganizationType, readonly OrganizationRole[]> = {
  school: ["institutional_admin", "teacher", "member"],
  club: ["club_coordinator", "teacher", "member"],
  independent_group: ["group_admin", "teacher", "member"],
  team: ["group_admin", "teacher", "member"],
  study_group: ["group_admin", "teacher", "member"],
  superclub: ["group_admin", "teacher", "member"],
};

/** Papéis mostrados como "responsáveis" na página pública (adultos responsáveis). */
const RESPONSIBLE_ROLES: OrganizationRole[] = ["institutional_admin", "club_coordinator", "group_admin", "teacher"];

const MANAGER_ROLES: OrganizationRole[] = ["institutional_admin", "club_coordinator", "group_admin"];

// ---------------------------------------------------------------------------
// Utilidades puras
// ---------------------------------------------------------------------------

/** Gera o endereço (slug) a partir do nome: minúsculas, sem acentos, com hífens. */
export function slugify(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return base.length >= 3 ? base : `grupo-${base || "novo"}`.slice(0, 60);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function uniqueSlug(db: Db, name: string): Promise<string> {
  const base = slugify(name);
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const [row] = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.slug, candidate))
      .limit(1);
    if (!row) return candidate;
  }
  return `${base}-${randomBytes(3).toString("hex")}`;
}

// ---------------------------------------------------------------------------
// Logo
// ---------------------------------------------------------------------------

/** Imagem do logo enviada no formulário, com o armazenamento (bucket `logos`). */
export interface LogoUpload {
  storage: FileStorage | null;
  bytes: Uint8Array;
}

/** Confere a imagem e guarda com nome novo. Devolve o caminho no bucket. */
async function storeLogo(upload: LogoUpload): Promise<string> {
  const check = checkLogo(upload.bytes);
  if (!check.ok) throw new ValidationError({ logo: [check.reason] });
  if (!upload.storage) {
    throw new DomainError("storage_unavailable", "O envio de logo não está disponível neste ambiente.");
  }
  const clean = stripLogoMetadata(check.type, upload.bytes);
  if (!clean) throw new ValidationError({ logo: ["Não foi possível ler a imagem. Salve de novo e tente outra vez."] });
  const path = logoPathFor(randomUUID(), check.type);
  await upload.storage.upload(path, clean, LOGO_TYPES[check.type].contentType);
  return path;
}

/** Guarda um logo conferido (bucket `logos`) para uma solicitação de organização (D-044). */
export async function storeOrganizationLogo(upload: LogoUpload): Promise<string> {
  return storeLogo(upload);
}

/** Apaga um logo que deixou de ser usado (falha no apagamento só vai para o log). */
export async function discardOrganizationLogo(storage: FileStorage | null, path: string | null) {
  return discardLogo(storage, path);
}

async function discardLogo(storage: FileStorage | null, path: string | null) {
  if (!storage || !path) return;
  await storage.remove([path]).catch((e) => console.error("Falha ao apagar logo antigo", e));
}

// ---------------------------------------------------------------------------
// Criação
// ---------------------------------------------------------------------------

const orgFields = {
  name: z.string().trim().min(3, "Informe pelo menos 3 caracteres.").max(160, "Use no máximo 160 caracteres."),
  description: z.string().trim().max(5000, "Use no máximo 5.000 caracteres.").optional(),
  municipalityIbge: z
    .string()
    .trim()
    .regex(/^\d{7}$/, "O código IBGE do município tem 7 dígitos.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  area: z.string().trim().max(120, "Use no máximo 120 caracteres.").optional(),
};

const groupSchema = z.object({
  ...orgFields,
  type: z.enum(["independent_group", "team", "study_group"]).default("independent_group"),
});

/** Quem fica como responsável pela organização criada pela administração (D-043). */
export interface LeaderOption {
  /** Conta que vira administradora da organização. Padrão: quem criou. */
  leaderId?: string;
}

async function checkLeader(db: Db, leaderId: string) {
  if (!z.uuid().safeParse(leaderId).success) throw new DomainError("leader", "Responsável inválido.");
  const [p] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, leaderId)).limit(1);
  if (!p) throw new DomainError("leader", "Responsável não encontrado.");
}

/**
 * Criação direta de grupo independente, equipe ou grupo de estudo. Desde a D-043 só a
 * administração Centauri cria organizações; as demais entram por solicitação
 * (/cadastrar-organizacao). O responsável indicado vira administrador do grupo.
 * O logo é opcional; se a criação falhar depois do envio, a imagem é apagada.
 */
export async function createIndependentGroup(
  db: Db,
  actor: Actor,
  input: z.input<typeof groupSchema>,
  logo?: LogoUpload,
  opts: LeaderOption = {},
) {
  authorize(actor, "group.create");
  const data = parseInput(groupSchema, input);
  const leaderId = opts.leaderId ?? actor.userId!;
  if (opts.leaderId) await checkLeader(db, opts.leaderId);
  const logoPath = logo ? await storeLogo(logo) : null;
  try {
    return await insertIndependentGroup(db, actor, data, logoPath, leaderId);
  } catch (e) {
    await discardLogo(logo?.storage ?? null, logoPath);
    throw e;
  }
}

async function insertIndependentGroup(
  db: Db,
  actor: Actor,
  data: z.output<typeof groupSchema>,
  logoPath: string | null,
  leaderId: string,
) {
  return db.transaction(async (tx) => {
    const slug = await uniqueSlug(tx, data.name);
    const [org] = await tx
      .insert(organizations)
      .values({
        type: data.type,
        name: data.name,
        slug,
        description: data.description || null,
        municipalityIbge: data.municipalityIbge ?? null,
        area: data.area || null,
        logoPath,
        status: "active",
        createdBy: actor.userId,
      })
      .returning({ id: organizations.id, slug: organizations.slug });
    await tx.insert(memberships).values({
      organizationId: org!.id,
      userId: leaderId,
      role: "group_admin",
      status: "active",
    });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "organization.create",
      targetType: "organization",
      targetId: org!.id,
      organizationId: org!.id,
      details: { type: data.type, logo: logoPath !== null },
    });
    return org!;
  });
}

const schoolSchema = z.object({
  ...orgFields,
  inepCode: z
    .string()
    .trim()
    .regex(/^\d{8}$/, "O código INEP tem 8 dígitos.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

/**
 * Pedido de cadastro de escola: fica pendente até a administração Centauri
 * confirmar (proposta D-015: código INEP + confirmação manual). Quem pede vira
 * administrador institucional quando a escola for aprovada.
 */
export async function requestSchool(
  db: Db,
  actor: Actor,
  input: z.input<typeof schoolSchema>,
  opts: LeaderOption = {},
) {
  authorize(actor, "school.request");
  const data = parseInput(schoolSchema, input);
  const leaderId = opts.leaderId ?? actor.userId!;
  if (opts.leaderId) await checkLeader(db, opts.leaderId);
  const org = await db.transaction(async (tx) => {
    if (data.inepCode) {
      const [dup] = await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(
          and(
            eq(organizations.inepCode, data.inepCode),
            isNull(organizations.deletedAt),
            sql`${organizations.status} <> 'rejected'`,
          ),
        )
        .limit(1);
      if (dup) throw new DomainError("duplicate", "Já existe uma escola com esse código INEP. Peça entrada nela.");
    }
    const slug = await uniqueSlug(tx, data.name);
    const [created] = await tx
      .insert(organizations)
      .values({
        type: "school",
        name: data.name,
        slug,
        description: data.description || null,
        municipalityIbge: data.municipalityIbge ?? null,
        area: data.area || null,
        inepCode: data.inepCode ?? null,
        status: "pending",
        createdBy: actor.userId,
      })
      .returning({ id: organizations.id, slug: organizations.slug });
    await tx.insert(memberships).values({
      organizationId: created!.id,
      userId: leaderId,
      role: "institutional_admin",
      status: "active",
    });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "organization.school_request",
      targetType: "organization",
      targetId: created!.id,
      organizationId: created!.id,
    });
    await notify(tx, await platformTeamIds(tx, ["centauri_admin", "super_admin"]), {
      kind: "school.request",
      title: `Novo pedido de cadastro de escola: ${data.name}`,
      link: "/admin/organizacoes",
    });
    return created!;
  });
  return org;
}

/** Papel de gestão de cada tipo de organização (quem administra). */
export const MANAGER_ROLE_BY_TYPE: Record<OrganizationType, OrganizationRole> = {
  school: "institutional_admin",
  club: "club_coordinator",
  independent_group: "group_admin",
  team: "group_admin",
  study_group: "group_admin",
  superclub: "group_admin",
};

/**
 * Cria a organização de uma solicitação aprovada (D-043), já ativa, com o
 * responsável como administrador. Roda dentro da transação de quem aprova;
 * a autorização é feita por quem chama (organization_request.review).
 */
export async function insertApprovedOrganization(
  tx: Db,
  input: {
    actorId: string;
    type: Exclude<OrganizationType, "superclub">;
    name: string;
    description: string | null;
    area: string | null;
    leaderId: string;
    logoPath?: string | null;
    website?: string | null;
    socialLinks?: string | null;
    foundedOn?: string | null;
    city?: string | null;
    state?: string | null;
  },
) {
  const slug = await uniqueSlug(tx, input.name);
  const [org] = await tx
    .insert(organizations)
    .values({
      type: input.type,
      name: input.name,
      slug,
      description: input.description,
      area: input.area,
      logoPath: input.logoPath ?? null,
      website: input.website ?? null,
      socialLinks: input.socialLinks ?? null,
      foundedOn: input.foundedOn ?? null,
      city: input.city ?? null,
      state: input.state ?? null,
      status: "active",
      createdBy: input.actorId,
      reviewedBy: input.actorId,
      reviewedAt: new Date(),
    })
    .returning({ id: organizations.id, slug: organizations.slug });
  await tx.insert(memberships).values({
    organizationId: org!.id,
    userId: input.leaderId,
    role: MANAGER_ROLE_BY_TYPE[input.type],
    status: "active",
  });
  await recordAudit(tx, {
    actorId: input.actorId,
    action: "organization.create",
    targetType: "organization",
    targetId: org!.id,
    organizationId: org!.id,
    details: { type: input.type, origin: "request" },
  });
  return org!;
}

const reviewSchema = z.object({
  organizationId: z.string().uuid(),
  approve: z.boolean(),
  note: z.string().trim().max(1000).optional(),
});

/** Administração Centauri aprova ou recusa o pedido de escola. */
export async function reviewSchool(db: Db, actor: Actor, input: z.input<typeof reviewSchema>) {
  authorize(actor, "organization.review");
  const data = parseInput(reviewSchema, input);
  if (!data.approve && !data.note) throw new DomainError("note_required", "Explique o motivo da recusa.");
  await db.transaction(async (tx) => {
    const [org] = await tx
      .update(organizations)
      .set({
        status: data.approve ? "active" : "rejected",
        reviewNote: data.note ?? null,
        reviewedBy: actor.userId,
        reviewedAt: new Date(),
      })
      .where(and(eq(organizations.id, data.organizationId), eq(organizations.status, "pending")))
      .returning({
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        createdBy: organizations.createdBy,
      });
    if (!org) throw new DomainError("not_found", "Pedido não encontrado ou já analisado.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: data.approve ? "organization.approve" : "organization.reject",
      targetType: "organization",
      targetId: org.id,
      organizationId: org.id,
      details: data.note ? { note: data.note } : {},
    });
    // Avisa o responsável (administrador institucional), que pode não ser quem cadastrou (D-043).
    const managers = await tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.organizationId, data.organizationId),
          eq(memberships.role, "institutional_admin"),
          eq(memberships.status, "active"),
        ),
      );
    await notify(tx, [org.createdBy, ...managers.map((m) => m.userId)], {
      kind: "school.review",
      title: data.approve ? `A escola ${org.name} foi aprovada` : `O cadastro da escola ${org.name} foi recusado`,
      body: data.note,
      link: data.approve ? `/o/${org.slug}` : undefined,
    });
  });
}

export async function listPendingSchools(db: Db, actor: Actor) {
  authorize(actor, "organization.review");
  return db
    .select({
      id: organizations.id,
      name: organizations.name,
      inepCode: organizations.inepCode,
      municipalityIbge: organizations.municipalityIbge,
      createdAt: organizations.createdAt,
      requester: profiles.displayName,
    })
    .from(organizations)
    .leftJoin(profiles, eq(profiles.id, organizations.createdBy))
    .where(and(eq(organizations.status, "pending"), isNull(organizations.deletedAt)))
    .orderBy(asc(organizations.createdAt));
}

const clubSchema = z.object({
  ...orgFields,
  schoolId: z.string().uuid(),
  type: z.enum(["club", "team", "study_group"]).default("club"),
});

/** Administrador institucional cria clube (ou equipe, grupo de estudo) vinculado à escola. */
export async function createClub(db: Db, actor: Actor, input: z.input<typeof clubSchema>) {
  const data = parseInput(clubSchema, input);
  const school = await requireOrganizationRef(db, data.schoolId);
  authorize(actor, "club.create_in_school", { kind: "organization", organization: school });
  const [schoolRow] = await db
    .select({ status: organizations.status })
    .from(organizations)
    .where(eq(organizations.id, school.id));
  if (schoolRow?.status !== "active") {
    throw new DomainError("school_pending", "A escola precisa estar aprovada para criar clubes.");
  }
  return db.transaction(async (tx) => {
    const slug = await uniqueSlug(tx, data.name);
    const [org] = await tx
      .insert(organizations)
      .values({
        type: data.type,
        parentId: school.id,
        name: data.name,
        slug,
        description: data.description || null,
        municipalityIbge: data.municipalityIbge ?? null,
        area: data.area || null,
        status: "active",
        createdBy: actor.userId,
      })
      .returning({ id: organizations.id, slug: organizations.slug });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "organization.create",
      targetType: "organization",
      targetId: org!.id,
      organizationId: org!.id,
      details: { type: data.type, parentId: school.id },
    });
    return org!;
  });
}

const updateSchema = z.object({
  organizationId: z.string().uuid(),
  name: orgFields.name,
  description: orgFields.description,
  municipalityIbge: orgFields.municipalityIbge,
  area: orgFields.area,
});

export async function updateOrganization(db: Db, actor: Actor, input: z.input<typeof updateSchema>) {
  const data = parseInput(updateSchema, input);
  const ref = await requireOrganizationRef(db, data.organizationId);
  authorize(actor, "organization.page.edit", { kind: "organization", organization: ref });
  await db.transaction(async (tx) => {
    await tx
      .update(organizations)
      .set({
        name: data.name,
        description: data.description || null,
        municipalityIbge: data.municipalityIbge ?? null,
        area: data.area || null,
      })
      .where(eq(organizations.id, ref.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "organization.update",
      targetType: "organization",
      targetId: ref.id,
      organizationId: ref.id,
    });
  });
}

/** Troca o logo (quem pode editar a página). O arquivo antigo é apagado depois da troca. */
export async function setOrganizationLogo(db: Db, actor: Actor, organizationId: string, logo: LogoUpload) {
  const id = z.string().uuid().parse(organizationId);
  const ref = await requireOrganizationRef(db, id);
  authorize(actor, "organization.page.edit", { kind: "organization", organization: ref });
  const path = await storeLogo(logo);
  let previous: string | null;
  try {
    previous = await replaceLogoPath(db, actor, ref.id, path);
  } catch (e) {
    await discardLogo(logo.storage, path);
    throw e;
  }
  await discardLogo(logo.storage, previous);
}

/** Tira o logo da página (quem pode editar a página). */
export async function removeOrganizationLogo(
  db: Db,
  storage: FileStorage | null,
  actor: Actor,
  organizationId: string,
) {
  const id = z.string().uuid().parse(organizationId);
  const ref = await requireOrganizationRef(db, id);
  authorize(actor, "organization.page.edit", { kind: "organization", organization: ref });
  const previous = await replaceLogoPath(db, actor, ref.id, null);
  await discardLogo(storage, previous);
}

async function replaceLogoPath(db: Db, actor: Actor, organizationId: string, path: string | null) {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ logoPath: organizations.logoPath })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .for("update");
    await tx.update(organizations).set({ logoPath: path }).where(eq(organizations.id, organizationId));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: path ? "organization.logo.set" : "organization.logo.remove",
      targetType: "organization",
      targetId: organizationId,
      organizationId,
    });
    return current?.logoPath ?? null;
  });
}

// ---------------------------------------------------------------------------
// Superclube (D-034)
// ---------------------------------------------------------------------------

const superclubSchema = z.object({ organizationId: z.string().uuid(), superclub: z.boolean() });

/**
 * Superadministrador transforma um grupo independente ativo no Superclube (só pode
 * haver um) ou devolve o Superclube a grupo independente. Papéis e participantes não mudam.
 */
export async function setSuperclub(db: Db, actor: Actor, input: z.input<typeof superclubSchema>) {
  authorize(actor, "organization.superclub.assign");
  const data = parseInput(superclubSchema, input);
  await db.transaction(async (tx) => {
    const [org] = await tx
      .select({ id: organizations.id, type: organizations.type, status: organizations.status })
      .from(organizations)
      .where(and(eq(organizations.id, data.organizationId), isNull(organizations.deletedAt)))
      .for("update");
    if (!org) throw new DomainError("not_found", "Organização não encontrada.");
    if (data.superclub) {
      if (org.type === "superclub") return;
      if (org.type !== "independent_group" || org.status !== "active") {
        throw new DomainError("superclub_type", "Só um grupo independente ativo pode virar o Superclube.");
      }
      const [current] = await tx
        .select({ name: organizations.name })
        .from(organizations)
        .where(and(eq(organizations.type, "superclub"), isNull(organizations.deletedAt)))
        .limit(1);
      if (current) {
        throw new DomainError(
          "superclub_exists",
          `${current.name} já é o Superclube. Desfaça antes de escolher outro.`,
        );
      }
    } else if (org.type !== "superclub") {
      return;
    }
    await tx
      .update(organizations)
      .set({ type: data.superclub ? "superclub" : "independent_group" })
      .where(eq(organizations.id, org.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: data.superclub ? "organization.superclub.set" : "organization.superclub.unset",
      targetType: "organization",
      targetId: org.id,
      organizationId: org.id,
    });
  });
}

/**
 * Logo para a rota `/o/[slug]/logo`, com a mesma regra de visibilidade da página:
 * pública para organizações ativas e públicas; nos demais casos, só para quem pode ver a página.
 */
export async function getOrganizationLogo(db: Db, actor: Actor, slug: string) {
  const [org] = await db
    .select({
      id: organizations.id,
      logoPath: organizations.logoPath,
      status: organizations.status,
      visibility: organizations.visibility,
    })
    .from(organizations)
    .where(and(eq(organizations.slug, slug), isNull(organizations.deletedAt)))
    .limit(1);
  if (!org?.logoPath) return null;
  const isPublic = org.status === "active" && org.visibility === "public";
  if (!isPublic) {
    const ref = (await loadOrganizationRef(db, org.id))!;
    const allowed =
      can(actor, "organization.members.view", { kind: "organization", organization: ref }) ||
      can(actor, "organization.review");
    if (!allowed) return null;
  }
  return { path: org.logoPath, isPublic };
}

// ---------------------------------------------------------------------------
// Consulta
// ---------------------------------------------------------------------------

const publicFilter = and(
  eq(organizations.status, "active"),
  eq(organizations.visibility, "public"),
  isNull(organizations.deletedAt),
);

export async function listPublicOrganizations(db: Db, opts: { q?: string; type?: OrganizationType } = {}) {
  const filters = [publicFilter];
  if (opts.q) {
    const pattern = `%${opts.q.slice(0, 100).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    filters.push(or(ilike(organizations.name, pattern), ilike(organizations.area, pattern)));
  }
  if (opts.type) filters.push(eq(organizations.type, opts.type));
  return (
    db
      .select({
        id: organizations.id,
        type: organizations.type,
        name: organizations.name,
        slug: organizations.slug,
        area: organizations.area,
        municipalityIbge: organizations.municipalityIbge,
        logoPath: organizations.logoPath,
      })
      .from(organizations)
      .where(and(...filters))
      // O Superclube vem sempre primeiro (D-034).
      .orderBy(sql`${organizations.type} = 'superclub' desc`, asc(organizations.name))
      .limit(100)
  );
}

export async function listMyOrganizations(db: Db, actor: Actor) {
  if (!actor.userId) return [];
  return db
    .select({
      id: organizations.id,
      type: organizations.type,
      name: organizations.name,
      slug: organizations.slug,
      logoPath: organizations.logoPath,
      orgStatus: organizations.status,
      role: memberships.role,
      status: memberships.status,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(
      and(
        eq(memberships.userId, actor.userId),
        sql`${memberships.status} <> 'removed'`,
        isNull(organizations.deletedAt),
      ),
    )
    .orderBy(asc(organizations.name));
}

/** Página da organização, com o que o ator pode ver e fazer. Pendentes e privadas só para participantes. */
export async function getOrganizationPage(db: Db, actor: Actor, slug: string) {
  const [org] = await db
    .select()
    .from(organizations)
    .where(and(eq(organizations.slug, slug), isNull(organizations.deletedAt)))
    .limit(1);
  if (!org) return null;
  const ref = (await loadOrganizationRef(db, org.id))!;
  const canSeeMembers = can(actor, "organization.members.view", { kind: "organization", organization: ref });
  const isPublic = org.status === "active" && org.visibility === "public";
  if (!isPublic && !canSeeMembers && !can(actor, "organization.review")) return null;

  const [parent, responsible, [memberCount], children, myMembership] = await Promise.all([
    org.parentId
      ? db
          .select({ name: organizations.name, slug: organizations.slug })
          .from(organizations)
          .where(eq(organizations.id, org.parentId))
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    // Só adultos responsáveis aparecem publicamente (Documento Mestre 5.2; beta só com maiores de 18).
    db
      .select({ userId: memberships.userId, role: memberships.role, name: profiles.displayName })
      .from(memberships)
      .innerJoin(profiles, eq(profiles.id, memberships.userId))
      .where(
        and(
          eq(memberships.organizationId, org.id),
          eq(memberships.status, "active"),
          inArray(memberships.role, RESPONSIBLE_ROLES),
        ),
      )
      .orderBy(asc(profiles.displayName)),
    db
      .select({ n: count() })
      .from(memberships)
      .where(and(eq(memberships.organizationId, org.id), eq(memberships.status, "active"))),
    db
      .select({ name: organizations.name, slug: organizations.slug, type: organizations.type })
      .from(organizations)
      .where(
        and(eq(organizations.parentId, org.id), eq(organizations.status, "active"), isNull(organizations.deletedAt)),
      )
      .orderBy(asc(organizations.name)),
    actor.userId
      ? db
          .select({ id: memberships.id, role: memberships.role, status: memberships.status })
          .from(memberships)
          .where(and(eq(memberships.organizationId, org.id), eq(memberships.userId, actor.userId)))
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
  ]);

  const resource = { kind: "organization" as const, organization: ref };
  return {
    org,
    ref,
    parent,
    responsible,
    memberCount: memberCount?.n ?? 0,
    children,
    myMembership,
    can: {
      manage: can(actor, "membership.manage", resource),
      edit: can(actor, "organization.page.edit", resource),
      createClub: org.type === "school" && org.status === "active" && can(actor, "club.create_in_school", resource),
      createPrivateForum: can(actor, "forum.private.create", resource),
      seeMembers: canSeeMembers,
      join:
        org.status === "active" &&
        can(actor, "membership.request") &&
        (!myMembership || myMembership.status === "removed"),
    },
  };
}

// ---------------------------------------------------------------------------
// Participantes
// ---------------------------------------------------------------------------

async function managerIds(db: Db, ref: OrganizationRef): Promise<string[]> {
  const scope = [ref.id, ...ref.ancestorIds];
  const rows = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        inArray(memberships.organizationId, scope),
        eq(memberships.status, "active"),
        inArray(memberships.role, MANAGER_ROLES),
      ),
    );
  return rows.map((r) => r.userId);
}

/** Pedido de entrada: fica pendente até um gestor aprovar. */
export async function requestMembership(db: Db, actor: Actor, organizationId: string) {
  authorize(actor, "membership.request");
  const ref = await requireOrganizationRef(db, organizationId);
  const [org] = await db
    .select({ name: organizations.name, slug: organizations.slug, status: organizations.status })
    .from(organizations)
    .where(eq(organizations.id, ref.id));
  if (org?.status !== "active") throw new DomainError("not_active", "Esta organização ainda não está ativa.");
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: memberships.id, status: memberships.status })
      .from(memberships)
      .where(and(eq(memberships.organizationId, ref.id), eq(memberships.userId, actor.userId!)));
    if (existing && existing.status !== "removed") {
      throw new DomainError(
        "exists",
        existing.status === "pending" ? "Seu pedido já está em análise." : "Você já participa.",
      );
    }
    if (existing) {
      await tx.update(memberships).set({ status: "pending", role: "member" }).where(eq(memberships.id, existing.id));
    } else {
      await tx
        .insert(memberships)
        .values({ organizationId: ref.id, userId: actor.userId!, role: "member", status: "pending" });
    }
    await notify(
      tx,
      await managerIds(tx, ref),
      { kind: "membership.request", title: `Novo pedido de entrada em ${org.name}`, link: `/o/${org.slug}/gerenciar` },
      actor.userId,
    );
  });
}

async function loadMembership(db: Db, membershipId: string) {
  const [m] = await db.select().from(memberships).where(eq(memberships.id, membershipId)).limit(1);
  if (!m) throw new DomainError("not_found", "Participação não encontrada.");
  const ref = await requireOrganizationRef(db, m.organizationId);
  const [org] = await db
    .select({ name: organizations.name, slug: organizations.slug, type: organizations.type })
    .from(organizations)
    .where(eq(organizations.id, m.organizationId));
  return { m, ref, org: org! };
}

const reviewMembershipSchema = z.object({ membershipId: z.string().uuid(), approve: z.boolean() });

export async function reviewMembership(db: Db, actor: Actor, input: z.input<typeof reviewMembershipSchema>) {
  const data = parseInput(reviewMembershipSchema, input);
  const { m, ref, org } = await loadMembership(db, data.membershipId);
  authorize(actor, "membership.manage", { kind: "organization", organization: ref });
  if (m.status !== "pending") throw new DomainError("not_pending", "Este pedido já foi analisado.");
  await db.transaction(async (tx) => {
    await tx
      .update(memberships)
      .set({ status: data.approve ? "active" : "removed" })
      .where(eq(memberships.id, m.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: data.approve ? "membership.approve" : "membership.reject",
      targetType: "user",
      targetId: m.userId,
      organizationId: ref.id,
    });
    await notify(tx, [m.userId], {
      kind: "membership.review",
      title: data.approve ? `Você agora participa de ${org.name}` : `Seu pedido para ${org.name} não foi aceito`,
      link: `/o/${org.slug}`,
    });
  });
}

const removeSchema = z.object({ membershipId: z.string().uuid(), reason: z.string().trim().max(500).optional() });

/** Remove alguém da organização. Não exclui a conta pessoal (Documento Mestre 6.3). */
export async function removeMember(db: Db, actor: Actor, input: z.input<typeof removeSchema>) {
  const data = parseInput(removeSchema, input);
  const { m, ref, org } = await loadMembership(db, data.membershipId);
  authorize(actor, "membership.manage", { kind: "organization", organization: ref });
  if (m.userId === actor.userId) throw new DomainError("self", "Para sair, use a opção Sair da organização.");
  await db.transaction(async (tx) => {
    await tx.update(memberships).set({ status: "removed" }).where(eq(memberships.id, m.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "membership.remove",
      targetType: "user",
      targetId: m.userId,
      organizationId: ref.id,
      details: data.reason ? { reason: data.reason } : {},
    });
    await notify(tx, [m.userId], {
      kind: "membership.removed",
      title: `Você foi removido de ${org.name}`,
      body: data.reason,
    });
  });
}

const roleSchema = z.object({
  membershipId: z.string().uuid(),
  role: z.enum(["institutional_admin", "club_coordinator", "group_admin", "teacher", "member"]),
});

export async function setMemberRole(db: Db, actor: Actor, input: z.input<typeof roleSchema>) {
  const data = parseInput(roleSchema, input);
  const { m, ref, org } = await loadMembership(db, data.membershipId);
  authorize(actor, "membership.manage", { kind: "organization", organization: ref });
  if (!ROLES_BY_TYPE[org.type].includes(data.role)) {
    throw new DomainError("invalid_role", "Este papel não existe neste tipo de organização.");
  }
  if (m.status !== "active") throw new DomainError("not_active", "Só participantes ativos recebem papel.");
  if (m.userId === actor.userId && MANAGER_ROLES.includes(m.role) && !MANAGER_ROLES.includes(data.role)) {
    const others = (await managerIds(db, { ...ref, ancestorIds: [] })).filter((id) => id !== actor.userId);
    if (others.length === 0)
      throw new DomainError("last_manager", "Indique outro responsável antes de deixar a gestão.");
  }
  await db.transaction(async (tx) => {
    await tx.update(memberships).set({ role: data.role }).where(eq(memberships.id, m.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "membership.role",
      targetType: "user",
      targetId: m.userId,
      organizationId: ref.id,
      details: { from: m.role, to: data.role },
    });
    await notify(tx, [m.userId], {
      kind: "membership.role",
      title: `Seu papel em ${org.name} agora é ${ROLE_LABELS[data.role]}`,
      link: `/o/${org.slug}`,
    });
  });
}

/** Sair da organização. O último gestor precisa passar a gestão antes. */
export async function leaveOrganization(db: Db, actor: Actor, organizationId: string) {
  if (!actor.userId) throw new DomainError("auth", "Entre na sua conta.");
  const [m] = await db
    .select()
    .from(memberships)
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userId, actor.userId)));
  if (!m || m.status === "removed") throw new DomainError("not_member", "Você não participa desta organização.");
  if (MANAGER_ROLES.includes(m.role) && m.status === "active") {
    const ref = await requireOrganizationRef(db, organizationId);
    const others = (await managerIds(db, { ...ref, ancestorIds: [] })).filter((id) => id !== actor.userId);
    if (others.length === 0) throw new DomainError("last_manager", "Indique outro responsável antes de sair.");
  }
  await db.transaction(async (tx) => {
    await tx.update(memberships).set({ status: "removed" }).where(eq(memberships.id, m.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "membership.leave",
      targetType: "user",
      targetId: actor.userId!,
      organizationId,
    });
  });
}

export async function listMembers(db: Db, actor: Actor, organizationId: string) {
  const ref = await requireOrganizationRef(db, organizationId);
  authorize(actor, "organization.members.view", { kind: "organization", organization: ref });
  const isManager = decide(actor, "membership.manage", { kind: "organization", organization: ref }).allowed;
  const rows = await db
    .select({
      id: memberships.id,
      userId: memberships.userId,
      role: memberships.role,
      status: memberships.status,
      name: profiles.displayName,
      createdAt: memberships.createdAt,
    })
    .from(memberships)
    .innerJoin(profiles, eq(profiles.id, memberships.userId))
    .where(
      and(
        eq(memberships.organizationId, ref.id),
        isManager ? sql`${memberships.status} <> 'removed'` : eq(memberships.status, "active"),
      ),
    )
    .orderBy(asc(memberships.status), asc(profiles.displayName));
  return { rows, isManager };
}

/** Papéis do ator nesta organização (inclui herdados). */
export function actorRolesIn(actor: Actor, ref: OrganizationRef) {
  return rolesInOrganization(actor, ref);
}

// ---------------------------------------------------------------------------
// Convites por link
// ---------------------------------------------------------------------------

export const INVITATION_DAYS = 14;

const inviteSchema = z.object({
  organizationId: z.string().uuid(),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido."),
  role: z.enum(["institutional_admin", "club_coordinator", "group_admin", "teacher", "member"]).default("member"),
});

/**
 * Cria convite e devolve o link para o gestor enviar (o envio por e-mail depende
 * do provedor, pendente). Guardamos só o hash do token.
 */
export async function createInvitation(db: Db, actor: Actor, input: z.input<typeof inviteSchema>) {
  const data = parseInput(inviteSchema, input);
  const ref = await requireOrganizationRef(db, data.organizationId);
  authorize(actor, "membership.manage", { kind: "organization", organization: ref });
  if (!ROLES_BY_TYPE[ref.type].includes(data.role)) {
    throw new DomainError("invalid_role", "Este papel não existe neste tipo de organização.");
  }
  const token = randomBytes(32).toString("base64url");
  await db.transaction(async (tx) => {
    const [inv] = await tx
      .insert(invitations)
      .values({
        organizationId: ref.id,
        email: data.email,
        role: data.role,
        tokenHash: hashToken(token),
        invitedBy: actor.userId,
        expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000),
      })
      .returning({ id: invitations.id });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "invitation.create",
      targetType: "invitation",
      targetId: inv!.id,
      organizationId: ref.id,
      details: { role: data.role },
    });
  });
  return { path: `/convites/${token}` };
}

export async function revokeInvitation(db: Db, actor: Actor, invitationId: string) {
  const [inv] = await db.select().from(invitations).where(eq(invitations.id, invitationId)).limit(1);
  if (!inv) throw new DomainError("not_found", "Convite não encontrado.");
  const ref = await requireOrganizationRef(db, inv.organizationId);
  authorize(actor, "membership.manage", { kind: "organization", organization: ref });
  await db.transaction(async (tx) => {
    await tx.update(invitations).set({ revokedAt: new Date() }).where(eq(invitations.id, inv.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "invitation.revoke",
      targetType: "invitation",
      targetId: inv.id,
      organizationId: ref.id,
    });
  });
}

export async function listInvitations(db: Db, actor: Actor, organizationId: string) {
  const ref = await requireOrganizationRef(db, organizationId);
  authorize(actor, "membership.manage", { kind: "organization", organization: ref });
  const rows = await db
    .select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      expiresAt: invitations.expiresAt,
      acceptedAt: invitations.acceptedAt,
      revokedAt: invitations.revokedAt,
      createdAt: invitations.createdAt,
    })
    .from(invitations)
    .where(eq(invitations.organizationId, ref.id))
    .orderBy(desc(invitations.createdAt))
    .limit(100);
  const now = Date.now();
  return rows.map((i) => ({
    ...i,
    state: i.acceptedAt
      ? ("accepted" as const)
      : i.revokedAt
        ? ("revoked" as const)
        : i.expiresAt.getTime() < now
          ? ("expired" as const)
          : ("open" as const),
  }));
}

/** Dados do convite para a página de aceite (sem revelar o e-mail completo a terceiros). */
export async function getInvitation(db: Db, token: string) {
  const [row] = await db
    .select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      expiresAt: invitations.expiresAt,
      acceptedAt: invitations.acceptedAt,
      revokedAt: invitations.revokedAt,
      orgName: organizations.name,
      orgSlug: organizations.slug,
      orgId: organizations.id,
    })
    .from(invitations)
    .innerJoin(organizations, eq(organizations.id, invitations.organizationId))
    .where(eq(invitations.tokenHash, hashToken(token)))
    .limit(1);
  if (!row) return null;
  const valid = !row.acceptedAt && !row.revokedAt && row.expiresAt.getTime() > Date.now();
  return { ...row, valid };
}

/** Aceita o convite. Só vale para a conta com o mesmo e-mail convidado. */
export async function acceptInvitation(db: Db, actor: Actor, token: string, actorEmail: string | null) {
  if (!actor.userId || actor.status !== "active") throw new DomainError("auth", "Entre na sua conta para aceitar.");
  const inv = await getInvitation(db, token);
  if (!inv || !inv.valid) throw new DomainError("invalid", "Este convite não é válido ou expirou.");
  if (!actorEmail || actorEmail.toLowerCase() !== inv.email.toLowerCase()) {
    throw new DomainError("email_mismatch", "Este convite foi enviado para outro e-mail. Entre com a conta convidada.");
  }
  await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(invitations)
      .set({ acceptedAt: new Date() })
      .where(and(eq(invitations.id, inv.id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
      .returning({ id: invitations.id });
    if (!claimed) throw new DomainError("invalid", "Este convite já foi usado.");
    await tx
      .insert(memberships)
      .values({ organizationId: inv.orgId, userId: actor.userId!, role: inv.role, status: "active" })
      .onConflictDoUpdate({
        target: [memberships.organizationId, memberships.userId],
        set: { role: inv.role, status: "active" },
      });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "invitation.accept",
      targetType: "invitation",
      targetId: inv.id,
      organizationId: inv.orgId,
      details: { role: inv.role },
    });
  });
  return { slug: inv.orgSlug };
}
