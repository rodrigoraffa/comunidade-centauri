import { and, desc, eq, lt } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { auditLog } from "@/lib/db/schema";
import { authorize, type Actor } from "@/modules/permissions";

export interface AuditEntryInput {
  actorId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  organizationId?: string;
  /** Só o mínimo necessário; nunca senhas, tokens ou dados pessoais além do preciso. */
  details?: Record<string, unknown>;
  /** "restricted": visível só para superadministradores. */
  sensitivity?: "partial" | "restricted";
}

/** Registra uma ação no audit_log (tabela somente inserção). */
export async function recordAudit(db: Db, entry: AuditEntryInput): Promise<void> {
  await db.insert(auditLog).values({
    actorId: entry.actorId,
    action: entry.action,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    organizationId: entry.organizationId ?? null,
    details: entry.details ?? {},
    sensitivity: entry.sensitivity ?? "partial",
  });
}

export interface AuditListOptions {
  limit?: number;
  /** Paginação por id decrescente. */
  beforeId?: number;
}

/** Lista o registro de auditoria respeitando o escopo do leitor. */
export async function listAudit(db: Db, actor: Actor, opts: AuditListOptions = {}) {
  const decision = authorize(actor, "audit.read");
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const filters = [];
  if (decision.scope !== "full") filters.push(eq(auditLog.sensitivity, "partial"));
  if (opts.beforeId) filters.push(lt(auditLog.id, opts.beforeId));
  return db
    .select()
    .from(auditLog)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(auditLog.id))
    .limit(limit);
}
