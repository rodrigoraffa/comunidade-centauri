import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { notifications, platformRoles } from "@/lib/db/schema";
import type { Actor } from "@/modules/permissions";

export interface NotificationInput {
  kind: string;
  title: string;
  body?: string;
  /** Caminho interno, ex.: /forum/t/<id>. */
  link?: string;
}

/** Cria notificações internas para os usuários indicados (sem repetir, sem o próprio autor). */
export async function notify(
  db: Db,
  userIds: Iterable<string | null | undefined>,
  input: NotificationInput,
  exceptUserId?: string | null,
) {
  const unique = [...new Set([...userIds].filter((id): id is string => Boolean(id) && id !== exceptUserId))];
  if (unique.length === 0) return;
  await db.insert(notifications).values(
    unique.map((userId) => ({
      userId,
      kind: input.kind,
      title: input.title.slice(0, 200),
      body: input.body?.slice(0, 1000) ?? null,
      link: input.link ?? null,
    })),
  );
}

/** Ids da equipe de moderação/administração da plataforma. */
export async function platformTeamIds(db: Db, roles: ("moderator" | "centauri_admin" | "super_admin")[]) {
  const rows = await db
    .selectDistinct({ userId: platformRoles.userId })
    .from(platformRoles)
    .where(inArray(platformRoles.role, roles));
  return rows.map((r) => r.userId);
}

export async function listNotifications(db: Db, actor: Actor, limit = 50) {
  if (!actor.userId) return [];
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, actor.userId))
    .orderBy(desc(notifications.createdAt))
    .limit(Math.min(limit, 200));
}

export async function unreadCount(db: Db, actor: Actor): Promise<number> {
  if (!actor.userId) return 0;
  const [row] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, actor.userId), isNull(notifications.readAt)));
  return row?.n ?? 0;
}

export async function markAllRead(db: Db, actor: Actor) {
  if (!actor.userId) return;
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, actor.userId), isNull(notifications.readAt)));
}
