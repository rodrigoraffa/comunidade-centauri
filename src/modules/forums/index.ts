import { and, asc, count, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import {
  forumAccessList,
  forumCategories,
  forums,
  memberships,
  organizations,
  posts,
  profiles,
  topics,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { notify } from "@/modules/notifications";
import { loadOrganizationRef } from "@/modules/organizations";
import { authorize, can, type Actor, type Resource } from "@/modules/permissions";

// ---------------------------------------------------------------------------
// Limites (antispam) — Política de moderação, seção de spam
// ---------------------------------------------------------------------------

export const RATE_LIMITS = { topicsPerHour: 5, postsPerHour: 30 } as const;

/** Texto exibido no lugar de conteúdo oculto pela moderação. */
export const HIDDEN_PLACEHOLDER = "Conteúdo ocultado pela moderação.";
export const DELETED_PLACEHOLDER = "Mensagem apagada pelo autor.";

// ---------------------------------------------------------------------------
// Contexto de fórum e permissões
// ---------------------------------------------------------------------------

export interface ForumContext {
  forum: typeof forums.$inferSelect;
  resource: Extract<Resource, { kind: "forum" }>;
  organization: { name: string; slug: string } | null;
  canRead: boolean;
  canPost: boolean;
  canModerate: boolean;
  /** Fórum exclusivo dos Membros Apoiadores. */
  exclusive: boolean;
}

/** Carrega o fórum e calcula o que o ator pode fazer nele. */
export async function loadForumContext(db: Db, actor: Actor, forumId: string): Promise<ForumContext | null> {
  if (!z.string().uuid().safeParse(forumId).success) return null;
  const [forum] = await db.select().from(forums).where(eq(forums.id, forumId)).limit(1);
  if (!forum) return null;
  let resource: ForumContext["resource"] = { kind: "forum", organization: null };
  let organization: ForumContext["organization"] = null;
  if (forum.organizationId) {
    const ref = await loadOrganizationRef(db, forum.organizationId);
    if (!ref) return null;
    let onAccessList = false;
    if (forum.access === "selected" && actor.userId) {
      const [row] = await db
        .select({ u: forumAccessList.userId })
        .from(forumAccessList)
        .where(and(eq(forumAccessList.forumId, forum.id), eq(forumAccessList.userId, actor.userId)));
      onAccessList = Boolean(row);
    }
    resource = { kind: "forum", organization: ref, access: forum.access, onAccessList };
    const [org] = await db
      .select({ name: organizations.name, slug: organizations.slug })
      .from(organizations)
      .where(eq(organizations.id, ref.id));
    organization = org ?? null;
  }
  const archived = forum.archivedAt !== null;
  const actions = forumActions(forum, resource);
  return {
    forum,
    resource,
    organization,
    exclusive: actions.exclusive,
    canRead: can(actor, actions.read, resource),
    canPost: !archived && can(actor, actions.post, resource),
    canModerate: can(actor, "post.moderate", resource),
  };
}

/**
 * Ações de leitura e publicação do fórum: privado (organização), exclusivo dos Membros Apoiadores
 * (fórum da plataforma com nível "supporters", D-039) ou público.
 */
function forumActions(forum: typeof forums.$inferSelect, resource: ForumContext["resource"]) {
  if (resource.organization !== null) {
    return { read: "forum.private.read", post: "forum.private.post", exclusive: false } as const;
  }
  if (forum.audience === "supporters") {
    return { read: "forum.exclusive.read", post: "forum.exclusive.post", exclusive: true } as const;
  }
  return { read: "forum.public.read", post: "forum.public.post", exclusive: false } as const;
}

async function requireForum(db: Db, actor: Actor, forumId: string, need: "read" | "post") {
  const ctx = await loadForumContext(db, actor, forumId);
  if (!ctx) throw new DomainError("not_found", "Fórum não encontrado.");
  const actions = forumActions(ctx.forum, ctx.resource);
  if (need === "read") {
    authorize(actor, actions.read, ctx.resource);
  } else {
    authorize(actor, actions.post, ctx.resource);
    if (ctx.forum.archivedAt) throw new DomainError("archived", "Este fórum está arquivado.");
  }
  return ctx;
}

// ---------------------------------------------------------------------------
// Fóruns
// ---------------------------------------------------------------------------

export async function listCategories(db: Db) {
  return db.select().from(forumCategories).orderBy(asc(forumCategories.position), asc(forumCategories.name));
}

/** Fóruns públicos agrupáveis por categoria, com número de tópicos visíveis. */
export async function listPublicForums(db: Db) {
  return db
    .select({
      id: forums.id,
      name: forums.name,
      description: forums.description,
      categoryId: forums.categoryId,
      categoryName: forumCategories.name,
      categoryPosition: forumCategories.position,
      audience: forums.audience,
      topicCount: sql<number>`(select count(*)::int from public.topics t where t.forum_id = public.forums.id and t.deleted_at is null and t.hidden_at is null)`,
    })
    .from(forums)
    .leftJoin(forumCategories, eq(forumCategories.id, forums.categoryId))
    .where(and(isNull(forums.organizationId), isNull(forums.archivedAt)))
    .orderBy(asc(forumCategories.position), asc(forums.name));
}

/** Fóruns privados de uma organização que o ator consegue ler. */
export async function listOrganizationForums(db: Db, actor: Actor, organizationId: string) {
  const rows = await db
    .select({ id: forums.id })
    .from(forums)
    .where(and(eq(forums.organizationId, organizationId), isNull(forums.archivedAt)))
    .orderBy(asc(forums.name));
  const result = [];
  for (const row of rows) {
    const ctx = await loadForumContext(db, actor, row.id);
    if (ctx?.canRead) result.push({ id: ctx.forum.id, name: ctx.forum.name, access: ctx.forum.access });
  }
  return result;
}

const publicForumSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(120),
  description: z.string().trim().max(1000).optional(),
  categoryId: z.string().uuid("Escolha uma categoria."),
  /** Fórum exclusivo dos Membros Apoiadores (D-039). */
  exclusive: z.boolean().default(false),
});

export async function createPublicForum(db: Db, actor: Actor, input: z.input<typeof publicForumSchema>) {
  authorize(actor, "forum.public.create");
  const data = parseInput(publicForumSchema, input);
  return db.transaction(async (tx) => {
    const [forum] = await tx
      .insert(forums)
      .values({
        name: data.name,
        description: data.description || null,
        categoryId: data.categoryId,
        audience: data.exclusive ? "supporters" : "registered",
        createdBy: actor.userId,
      })
      .returning({ id: forums.id });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "forum.create",
      targetType: "forum",
      targetId: forum!.id,
      details: data.exclusive ? { audience: "supporters" } : undefined,
    });
    return forum!;
  });
}

const privateForumSchema = z.object({
  organizationId: z.string().uuid(),
  name: z.string().trim().min(2, "Informe o nome.").max(120),
  description: z.string().trim().max(1000).optional(),
  access: z.enum(["organization", "selected"]).default("organization"),
});

export async function createPrivateForum(db: Db, actor: Actor, input: z.input<typeof privateForumSchema>) {
  const data = parseInput(privateForumSchema, input);
  const ref = await loadOrganizationRef(db, data.organizationId);
  if (!ref) throw new DomainError("not_found", "Organização não encontrada.");
  authorize(actor, "forum.private.create", { kind: "organization", organization: ref });
  return db.transaction(async (tx) => {
    const [forum] = await tx
      .insert(forums)
      .values({
        organizationId: ref.id,
        name: data.name,
        description: data.description || null,
        access: data.access,
        createdBy: actor.userId,
      })
      .returning({ id: forums.id });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "forum.create",
      targetType: "forum",
      targetId: forum!.id,
      organizationId: ref.id,
      details: { access: data.access },
    });
    return forum!;
  });
}

const accessListSchema = z.object({ forumId: z.string().uuid(), userId: z.string().uuid(), allow: z.boolean() });

/** Inclui ou retira alguém da lista de um fórum com acesso selecionado. Só participantes ativos. */
export async function setForumAccess(db: Db, actor: Actor, input: z.input<typeof accessListSchema>) {
  const data = parseInput(accessListSchema, input);
  const ctx = await loadForumContext(db, actor, data.forumId);
  if (!ctx || !ctx.resource.organization) throw new DomainError("not_found", "Fórum não encontrado.");
  authorize(actor, "membership.manage", { kind: "organization", organization: ctx.resource.organization });
  await db.transaction(async (tx) => {
    if (data.allow) {
      const [m] = await tx
        .select({ id: memberships.id })
        .from(memberships)
        .where(
          and(
            eq(memberships.organizationId, ctx.resource.organization!.id),
            eq(memberships.userId, data.userId),
            eq(memberships.status, "active"),
          ),
        );
      if (!m) throw new DomainError("not_member", "Só participantes ativos podem entrar na lista.");
      await tx
        .insert(forumAccessList)
        .values({ forumId: ctx.forum.id, userId: data.userId, addedBy: actor.userId })
        .onConflictDoNothing();
    } else {
      await tx
        .delete(forumAccessList)
        .where(and(eq(forumAccessList.forumId, ctx.forum.id), eq(forumAccessList.userId, data.userId)));
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      action: data.allow ? "forum.access.grant" : "forum.access.revoke",
      targetType: "user",
      targetId: data.userId,
      organizationId: ctx.resource.organization!.id,
      details: { forumId: ctx.forum.id },
    });
  });
}

export async function listForumAccess(db: Db, forumId: string) {
  return db
    .select({ userId: forumAccessList.userId })
    .from(forumAccessList)
    .where(eq(forumAccessList.forumId, forumId));
}

// ---------------------------------------------------------------------------
// Tópicos e respostas
// ---------------------------------------------------------------------------

export const TOPICS_PAGE_SIZE = 30;

export async function listTopics(db: Db, actor: Actor, forumId: string) {
  const ctx = await requireForum(db, actor, forumId, "read");
  const filters = [eq(topics.forumId, ctx.forum.id), isNull(topics.deletedAt)];
  if (!ctx.canModerate) {
    // Tópico oculto continua visível para o próprio autor.
    filters.push(
      actor.userId
        ? sql`(${topics.hiddenAt} is null or ${topics.authorId} = ${actor.userId})`
        : isNull(topics.hiddenAt),
    );
  }
  const rows = await db
    .select({
      id: topics.id,
      title: topics.title,
      createdAt: topics.createdAt,
      lastPostAt: topics.lastPostAt,
      lockedAt: topics.lockedAt,
      hiddenAt: topics.hiddenAt,
      author: profiles.displayName,
      replies: sql<number>`(select greatest(count(*)::int - 1, 0) from public.posts p where p.topic_id = public.topics.id and p.deleted_at is null)`,
    })
    .from(topics)
    .leftJoin(profiles, eq(profiles.id, topics.authorId))
    .where(and(...filters))
    .orderBy(desc(topics.lastPostAt))
    .limit(TOPICS_PAGE_SIZE);
  return { ctx, topics: rows };
}

async function assertRate(db: Db, actor: Actor, kind: "topic" | "post") {
  const since = new Date(Date.now() - 3_600_000);
  const table = kind === "topic" ? topics : posts;
  const [row] = await db
    .select({ n: count() })
    .from(table)
    .where(and(eq(table.authorId, actor.userId!), gt(table.createdAt, since)));
  const limit = kind === "topic" ? RATE_LIMITS.topicsPerHour : RATE_LIMITS.postsPerHour;
  if ((row?.n ?? 0) >= limit) {
    throw new DomainError(
      "rate_limited",
      kind === "topic"
        ? `Você pode abrir até ${limit} tópicos por hora. Tente de novo mais tarde.`
        : `Você pode publicar até ${limit} mensagens por hora. Tente de novo mais tarde.`,
    );
  }
}

const bodyField = z.string().trim().min(1, "Escreva a mensagem.").max(10000, "Use no máximo 10.000 caracteres.");

const topicSchema = z.object({
  forumId: z.string().uuid(),
  title: z
    .string()
    .trim()
    .min(3, "O título precisa de pelo menos 3 caracteres.")
    .max(160, "Use no máximo 160 caracteres."),
  body: bodyField,
});

export async function createTopic(db: Db, actor: Actor, input: z.input<typeof topicSchema>) {
  const data = parseInput(topicSchema, input);
  const ctx = await requireForum(db, actor, data.forumId, "post");
  await assertRate(db, actor, "topic");
  return db.transaction(async (tx) => {
    const [topic] = await tx
      .insert(topics)
      .values({ forumId: ctx.forum.id, authorId: actor.userId, title: data.title })
      .returning({ id: topics.id });
    await tx.insert(posts).values({ topicId: topic!.id, authorId: actor.userId, body: data.body });
    return topic!;
  });
}

/** Tópico com mensagens; conteúdo oculto/apagado é substituído conforme quem lê. */
export async function getTopic(db: Db, actor: Actor, topicId: string) {
  if (!z.string().uuid().safeParse(topicId).success) return null;
  const [topic] = await db
    .select()
    .from(topics)
    .where(and(eq(topics.id, topicId), isNull(topics.deletedAt)))
    .limit(1);
  if (!topic) return null;
  const ctx = await loadForumContext(db, actor, topic.forumId);
  if (!ctx?.canRead) return null;
  const isAuthor = actor.userId !== null && topic.authorId === actor.userId;
  if (topic.hiddenAt && !ctx.canModerate && !isAuthor) return null;
  const rows = await db
    .select({
      id: posts.id,
      authorId: posts.authorId,
      author: profiles.displayName,
      body: posts.body,
      createdAt: posts.createdAt,
      editedAt: posts.editedAt,
      hiddenAt: posts.hiddenAt,
      hiddenReason: posts.hiddenReason,
      deletedAt: posts.deletedAt,
    })
    .from(posts)
    .leftJoin(profiles, eq(profiles.id, posts.authorId))
    .where(eq(posts.topicId, topic.id))
    .orderBy(asc(posts.createdAt))
    .limit(500);
  const shown = rows.map((p) => {
    const mine = actor.userId !== null && p.authorId === actor.userId;
    let body: string | null = p.body;
    let state: "visible" | "hidden" | "deleted" = "visible";
    if (p.deletedAt) {
      state = "deleted";
      body = null;
    } else if (p.hiddenAt) {
      state = "hidden";
      // Moderação e o autor veem o texto, com o aviso; os demais veem só o aviso.
      if (!ctx.canModerate && !mine) body = null;
    }
    return {
      id: p.id,
      author: p.author ?? "Conta removida",
      authorId: p.authorId,
      body,
      state,
      hiddenReason: state === "hidden" && (ctx.canModerate || mine) ? p.hiddenReason : null,
      createdAt: p.createdAt,
      editedAt: p.editedAt,
      mine,
    };
  });
  return {
    topic,
    ctx,
    posts: shown,
    canReply: ctx.canPost && !topic.lockedAt && !topic.hiddenAt,
  };
}

const replySchema = z.object({ topicId: z.string().uuid(), body: bodyField });

export async function replyToTopic(db: Db, actor: Actor, input: z.input<typeof replySchema>) {
  const data = parseInput(replySchema, input);
  const [topic] = await db
    .select()
    .from(topics)
    .where(and(eq(topics.id, data.topicId), isNull(topics.deletedAt)))
    .limit(1);
  if (!topic) throw new DomainError("not_found", "Tópico não encontrado.");
  await requireForum(db, actor, topic.forumId, "post");
  if (topic.lockedAt) throw new DomainError("locked", "Este tópico está fechado para respostas.");
  if (topic.hiddenAt) throw new DomainError("hidden", "Este tópico está oculto pela moderação.");
  await assertRate(db, actor, "post");
  return db.transaction(async (tx) => {
    const [post] = await tx
      .insert(posts)
      .values({ topicId: topic.id, authorId: actor.userId, body: data.body })
      .returning({ id: posts.id });
    await tx.update(topics).set({ lastPostAt: new Date() }).where(eq(topics.id, topic.id));
    // Avisa autor do tópico e quem já respondeu (sem o próprio autor da resposta).
    const participants = await tx
      .selectDistinct({ id: posts.authorId })
      .from(posts)
      .where(and(eq(posts.topicId, topic.id), isNull(posts.deletedAt)));
    await notify(
      tx,
      [topic.authorId, ...participants.map((p) => p.id)],
      { kind: "forum.reply", title: `Nova resposta em "${topic.title}"`, link: `/forum/t/${topic.id}` },
      actor.userId,
    );
    return post!;
  });
}

async function loadOwnPost(db: Db, actor: Actor, postId: string) {
  if (!actor.userId) throw new DomainError("auth", "Entre na sua conta.");
  const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
  if (!post || post.deletedAt) throw new DomainError("not_found", "Mensagem não encontrada.");
  if (post.authorId !== actor.userId) throw new DomainError("not_author", "Só quem escreveu pode alterar a mensagem.");
  return post;
}

const editSchema = z.object({ postId: z.string().uuid(), body: bodyField });

export async function editPost(db: Db, actor: Actor, input: z.input<typeof editSchema>) {
  const data = parseInput(editSchema, input);
  const post = await loadOwnPost(db, actor, data.postId);
  const [topic] = await db.select().from(topics).where(eq(topics.id, post.topicId));
  // Precisa continuar podendo publicar no fórum (suspensão, bloqueio, saída da organização).
  await requireForum(db, actor, topic!.forumId, "post");
  if (post.hiddenAt) throw new DomainError("hidden", "Mensagem oculta pela moderação não pode ser editada.");
  await db.update(posts).set({ body: data.body, editedAt: new Date() }).where(eq(posts.id, post.id));
  return { topicId: post.topicId };
}

/** Apaga a própria mensagem. Se for a primeira do tópico, o tópico inteiro sai do ar. */
export async function deleteOwnPost(db: Db, actor: Actor, postId: string) {
  if (!z.string().uuid().safeParse(postId).success) throw new DomainError("not_found", "Mensagem não encontrada.");
  const post = await loadOwnPost(db, actor, postId);
  await db.transaction(async (tx) => {
    const now = new Date();
    await tx.update(posts).set({ deletedAt: now }).where(eq(posts.id, post.id));
    const [first] = await tx
      .select({ id: posts.id })
      .from(posts)
      .where(eq(posts.topicId, post.topicId))
      .orderBy(asc(posts.createdAt))
      .limit(1);
    if (first?.id === post.id) await tx.update(topics).set({ deletedAt: now }).where(eq(topics.id, post.topicId));
  });
  return { topicId: post.topicId };
}

const lockSchema = z.object({ topicId: z.string().uuid(), locked: z.boolean() });

export async function setTopicLocked(db: Db, actor: Actor, input: z.input<typeof lockSchema>) {
  const data = parseInput(lockSchema, input);
  const [topic] = await db.select().from(topics).where(eq(topics.id, data.topicId)).limit(1);
  if (!topic) throw new DomainError("not_found", "Tópico não encontrado.");
  const ctx = await loadForumContext(db, actor, topic.forumId);
  if (!ctx) throw new DomainError("not_found", "Fórum não encontrado.");
  authorize(actor, "post.moderate", ctx.resource);
  await db.transaction(async (tx) => {
    await tx
      .update(topics)
      .set({ lockedAt: data.locked ? new Date() : null })
      .where(eq(topics.id, topic.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: data.locked ? "topic.lock" : "topic.unlock",
      targetType: "topic",
      targetId: topic.id,
      organizationId: ctx.resource.organization?.id,
    });
  });
}

/** Últimas mensagens públicas visíveis de uma pessoa (para o perfil). */
export async function recentPublicPosts(db: Db, userId: string, limit = 10) {
  return db
    .select({ topicId: topics.id, title: topics.title, createdAt: posts.createdAt })
    .from(posts)
    .innerJoin(topics, eq(topics.id, posts.topicId))
    .innerJoin(forums, eq(forums.id, topics.forumId))
    .where(
      and(
        eq(posts.authorId, userId),
        isNull(posts.deletedAt),
        isNull(posts.hiddenAt),
        isNull(topics.deletedAt),
        isNull(topics.hiddenAt),
        isNull(forums.organizationId),
      ),
    )
    .orderBy(desc(posts.createdAt))
    .limit(limit);
}

/** Usado pela moderação: onde está um conteúdo e quem o escreveu. */
export async function locateContent(db: Db, target: { type: "post" | "topic"; id: string }) {
  if (target.type === "post") {
    const [row] = await db
      .select({
        authorId: posts.authorId,
        topicId: posts.topicId,
        forumId: topics.forumId,
        organizationId: forums.organizationId,
        excerpt: posts.body,
        hiddenAt: posts.hiddenAt,
        title: topics.title,
      })
      .from(posts)
      .innerJoin(topics, eq(topics.id, posts.topicId))
      .innerJoin(forums, eq(forums.id, topics.forumId))
      .where(and(eq(posts.id, target.id), isNull(posts.deletedAt)));
    return row ?? null;
  }
  const [row] = await db
    .select({
      authorId: topics.authorId,
      topicId: topics.id,
      forumId: topics.forumId,
      organizationId: forums.organizationId,
      excerpt: topics.title,
      hiddenAt: topics.hiddenAt,
      title: topics.title,
    })
    .from(topics)
    .innerJoin(forums, eq(forums.id, topics.forumId))
    .where(and(eq(topics.id, target.id), isNull(topics.deletedAt)));
  return row ?? null;
}

/** Oculta ou reexibe um conteúdo (chamado pela moderação dentro da transação dela). */
export async function setContentHidden(
  db: Db,
  target: { type: "post" | "topic"; id: string },
  hidden: boolean,
  reason: string | null,
) {
  const values = { hiddenAt: hidden ? new Date() : null, hiddenReason: hidden ? reason : null };
  if (target.type === "post") await db.update(posts).set(values).where(eq(posts.id, target.id));
  else await db.update(topics).set(values).where(eq(topics.id, target.id));
}

export async function forumNames(db: Db, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const rows = await db.select({ id: forums.id, name: forums.name }).from(forums).where(inArray(forums.id, ids));
  return new Map(rows.map((r) => [r.id, r.name]));
}
