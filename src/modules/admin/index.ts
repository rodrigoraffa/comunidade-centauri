import { and, count, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { authUsers, organizations, platformRoles, profiles } from "@/lib/db/schema";
import { DomainError, databaseRuleMessage } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { authorize, PLATFORM_ROLES, type Actor, type PlatformRole } from "@/modules/permissions";

// ---------------------------------------------------------------------------
// Indicadores
// ---------------------------------------------------------------------------

export async function getAdminStats(db: Db, actor: Actor) {
  authorize(actor, "admin.panel.access");
  const [[users], [blocked], orgsByType] = await Promise.all([
    db.select({ n: count() }).from(profiles),
    db.select({ n: count() }).from(profiles).where(eq(profiles.status, "blocked")),
    db
      .select({ type: organizations.type, n: count() })
      .from(organizations)
      .where(isNull(organizations.deletedAt))
      .groupBy(organizations.type),
  ]);
  return {
    users: users?.n ?? 0,
    blockedUsers: blocked?.n ?? 0,
    organizationsByType: Object.fromEntries(orgsByType.map((r) => [r.type, r.n])) as Record<string, number>,
  };
}

// ---------------------------------------------------------------------------
// Usuários
// ---------------------------------------------------------------------------

const listUsersSchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export const USERS_PAGE_SIZE = 25;

export interface AdminUserRow {
  id: string;
  displayName: string;
  email: string | null;
  status: "active" | "blocked" | "pending_guardian";
  roles: PlatformRole[];
  createdAt: Date;
  lastSignInAt: Date | null;
}

export async function listUsers(db: Db, actor: Actor, input: z.input<typeof listUsersSchema> = {}) {
  authorize(actor, "users.list");
  const { q, page } = parseInput(listUsersSchema, input);
  const pattern = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const where = pattern ? or(ilike(profiles.displayName, pattern), ilike(authUsers.email, pattern)) : undefined;

  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: profiles.id,
        displayName: profiles.displayName,
        email: authUsers.email,
        status: profiles.status,
        createdAt: profiles.createdAt,
        lastSignInAt: authUsers.lastSignInAt,
        roles: sql<PlatformRole[]>`coalesce(
          (select array_agg(pr.role::text order by pr.role) from public.platform_roles pr where pr.user_id = ${profiles.id}),
          '{}'
        )`,
      })
      .from(profiles)
      .innerJoin(authUsers, eq(authUsers.id, profiles.id))
      .where(where)
      .orderBy(desc(profiles.createdAt))
      .limit(USERS_PAGE_SIZE)
      .offset((page - 1) * USERS_PAGE_SIZE),
    db.select({ n: count() }).from(profiles).innerJoin(authUsers, eq(authUsers.id, profiles.id)).where(where),
  ]);
  return { rows: rows as AdminUserRow[], total: total?.n ?? 0, page, pageSize: USERS_PAGE_SIZE };
}

const blockSchema = z.object({
  userId: z.string().uuid(),
  blocked: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

/** Bloqueia ou desbloqueia uma conta. Só superadministrador mexe em quem tem papel global. */
export async function setUserBlocked(db: Db, actor: Actor, input: z.input<typeof blockSchema>): Promise<void> {
  await db.transaction((tx) => setUserBlockedInTx(tx, actor, input));
}

async function setUserBlockedInTx(db: Db, actor: Actor, input: z.input<typeof blockSchema>) {
  authorize(actor, "user.block");
  const data = parseInput(blockSchema, input);
  if (data.blocked && !data.reason) {
    throw new DomainError("reason_required", "Informe o motivo do bloqueio.");
  }
  if (data.userId === actor.userId) throw new DomainError("self", "Você não pode bloquear a própria conta.");

  const targetRoles = await db
    .select({ role: platformRoles.role })
    .from(platformRoles)
    .where(eq(platformRoles.userId, data.userId));
  if (targetRoles.length > 0 && !actor.platformRoles.includes("super_admin")) {
    throw new DomainError("protected", "Só um superadministrador pode bloquear contas com papel administrativo.");
  }

  // D-045: desbloquear não libera conta de menor sem aprovação do responsável.
  const [current] = await db
    .select({ status: profiles.status })
    .from(profiles)
    .where(eq(profiles.id, data.userId))
    .limit(1);
  if (current?.status === "pending_guardian") {
    throw new DomainError("pending_guardian", "Esta conta de menor aguarda a aprovação do responsável.");
  }

  const updated = await db
    .update(profiles)
    .set(
      data.blocked
        ? { status: "blocked", blockedReason: data.reason ?? null, blockedAt: new Date() }
        : { status: "active", blockedReason: null, blockedAt: null },
    )
    .where(eq(profiles.id, data.userId))
    .returning({ id: profiles.id });
  if (updated.length === 0) throw new DomainError("not_found", "Usuário não encontrado.");

  await recordAudit(db, {
    actorId: actor.userId,
    action: data.blocked ? "user.block" : "user.unblock",
    targetType: "user",
    targetId: data.userId,
    details: data.blocked ? { reason: data.reason } : {},
  });
}

const roleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(PLATFORM_ROLES),
  grant: z.boolean(),
});

/** Concede ou revoga papel global. Só superadministrador; registrado como sensível. */
export async function setPlatformRole(db: Db, actor: Actor, input: z.input<typeof roleSchema>): Promise<void> {
  await db.transaction((tx) => setPlatformRoleInTx(tx, actor, input));
}

async function setPlatformRoleInTx(db: Db, actor: Actor, input: z.input<typeof roleSchema>) {
  authorize(actor, "platform_roles.manage");
  const data = parseInput(roleSchema, input);
  if (!data.grant && data.userId === actor.userId && data.role === "super_admin") {
    throw new DomainError("self", "Você não pode remover o próprio papel de superadministrador.");
  }

  const [target] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, data.userId)).limit(1);
  if (!target) throw new DomainError("not_found", "Usuário não encontrado.");

  try {
    if (data.grant) {
      await db
        .insert(platformRoles)
        .values({ userId: data.userId, role: data.role, grantedBy: actor.userId })
        .onConflictDoNothing();
    } else {
      await db
        .delete(platformRoles)
        .where(and(eq(platformRoles.userId, data.userId), eq(platformRoles.role, data.role)));
    }
  } catch (error) {
    const msg = databaseRuleMessage(error);
    if (msg) throw new DomainError("db_rule", msg);
    throw error;
  }

  await recordAudit(db, {
    actorId: actor.userId,
    action: data.grant ? "platform_role.grant" : "platform_role.revoke",
    targetType: "user",
    targetId: data.userId,
    details: { role: data.role },
    sensitivity: "restricted",
  });
}

// ---------------------------------------------------------------------------
// Organizações
// ---------------------------------------------------------------------------

export async function listOrganizationsForAdmin(db: Db, actor: Actor, opts: { limit?: number } = {}) {
  authorize(actor, "admin.panel.access");
  const limit = Math.min(opts.limit ?? 50, 200);
  return db
    .select({
      id: organizations.id,
      type: organizations.type,
      name: organizations.name,
      slug: organizations.slug,
      parentId: organizations.parentId,
      visibility: organizations.visibility,
      status: organizations.status,
      createdAt: organizations.createdAt,
    })
    .from(organizations)
    .where(isNull(organizations.deletedAt))
    .orderBy(desc(organizations.createdAt))
    .limit(limit);
}

/** Nomes de exibição dos usuários citados (para o registro de auditoria). */
export async function displayNames(db: Db, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return new Map();
  const rows = await db
    .select({ id: profiles.id, name: profiles.displayName })
    .from(profiles)
    .where(inArray(profiles.id, unique));
  return new Map(rows.map((r) => [r.id, r.name]));
}
