import { createHash, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import type { FileStorage } from "@/adapters/storage/types";
import type { Db } from "@/lib/db";
import {
  ASTEROID_RESOURCE_KINDS,
  ASTEROID_RESOURCE_LEVELS,
  asteroidCampaigns,
  asteroidPlatforms,
  asteroidResourceCategories,
  asteroidResourceProgress,
  asteroidResources,
  asteroidSettings,
  asteroidTrainingVideos,
  asteroidVideoProgress,
  asteroidXpRules,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { checkFile, FILE_TYPE_INFO, MAX_FILE_BYTES, safeFileName, typeFromName } from "@/modules/library";
import { authorize, type Actor } from "@/modules/permissions";
import { awardRuleXp, evaluateAchievements } from "./gamification";
import { parseYoutubeId } from "./rules";

/**
 * Central de Treinamento (vídeos do YouTube), Estação de Análise (plataformas
 * externas) e Biblioteca do Pesquisador (D-046). Tudo editável no painel.
 */

const uuid = z.uuid("Registro não encontrado.");
const httpsUrl = z
  .string()
  .trim()
  .max(500, "Use no máximo 500 caracteres.")
  .refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), "Informe um endereço que comece com https://.");
const position = z.coerce.number().int().min(0, "Mínimo 0.").max(999, "Máximo 999.").default(0);
const xpRuleKey = z
  .string()
  .trim()
  .refine((v) => v === "" || /^[a-z_]{3,40}$/.test(v), "Regra inválida.")
  .default("");

export const LEVEL_LABELS = { basic: "Básico", intermediate: "Intermediário", advanced: "Avançado" } as const;

async function ensureRule(db: Db, key: string) {
  if (!key) return null;
  const [r] = await db.select({ key: asteroidXpRules.key }).from(asteroidXpRules).where(eq(asteroidXpRules.key, key));
  if (!r) throw new DomainError("not_found", "Regra de XP não encontrada.");
  return r.key;
}

// ---------------------------------------------------------------------------
// Vídeos
// ---------------------------------------------------------------------------

export async function listPublishedVideos(db: Db, userId: string | null) {
  const videos = await db
    .select()
    .from(asteroidTrainingVideos)
    .where(eq(asteroidTrainingVideos.published, true))
    .orderBy(asc(asteroidTrainingVideos.position), asc(asteroidTrainingVideos.createdAt));
  const done = userId
    ? await db
        .select({ id: asteroidVideoProgress.videoId })
        .from(asteroidVideoProgress)
        .where(eq(asteroidVideoProgress.userId, userId))
    : [];
  const set = new Set(done.map((d) => d.id));
  return videos.map((v) => ({ ...v, completed: set.has(v.id) }));
}

export async function listVideosForAdmin(db: Db, actor: Actor) {
  authorize(actor, "planetary.manage");
  return db
    .select()
    .from(asteroidTrainingVideos)
    .orderBy(asc(asteroidTrainingVideos.position), asc(asteroidTrainingVideos.createdAt));
}

const videoSchema = z.object({
  title: z.string().trim().min(3, "Título muito curto.").max(200, "Use no máximo 200 caracteres."),
  description: z.string().trim().max(3000, "Use no máximo 3.000 caracteres.").default(""),
  youtube: z
    .string()
    .trim()
    .max(300)
    .refine(
      (v) => v === "" || parseYoutubeId(v) !== null,
      "Cole o endereço do vídeo no YouTube (ou o código de 11 caracteres).",
    )
    .default(""),
  position,
  published: z.boolean(),
  xpRuleKey,
});
export type VideoInput = z.input<typeof videoSchema>;

export async function saveVideo(db: Db, actor: Actor, id: string | null, input: VideoInput) {
  authorize(actor, "planetary.manage");
  const d = parseInput(videoSchema, input);
  if (id !== null && !uuid.safeParse(id).success) throw new DomainError("not_found", "Vídeo não encontrado.");
  const values = {
    title: d.title,
    description: d.description,
    youtubeId: d.youtube ? parseYoutubeId(d.youtube) : null,
    position: d.position,
    published: d.published,
    xpRuleKey: await ensureRule(db, d.xpRuleKey),
  };
  return db.transaction(async (tx) => {
    const [row] = id
      ? await tx
          .update(asteroidTrainingVideos)
          .set(values)
          .where(eq(asteroidTrainingVideos.id, id))
          .returning({ id: asteroidTrainingVideos.id })
      : await tx.insert(asteroidTrainingVideos).values(values).returning({ id: asteroidTrainingVideos.id });
    if (!row) throw new DomainError("not_found", "Vídeo não encontrado.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: id ? "planetary.video.update" : "planetary.video.create",
      targetType: "asteroid_training_video",
      targetId: row.id,
      details: { youtubeId: values.youtubeId, published: values.published },
    });
    return row.id;
  });
}

export async function deleteVideo(db: Db, actor: Actor, id: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Vídeo não encontrado.");
  await db.transaction(async (tx) => {
    const gone = await tx
      .delete(asteroidTrainingVideos)
      .where(eq(asteroidTrainingVideos.id, id))
      .returning({ id: asteroidTrainingVideos.id });
    if (gone.length === 0) throw new DomainError("not_found", "Vídeo não encontrado.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.video.delete",
      targetType: "asteroid_training_video",
      targetId: id,
    });
  });
}

/**
 * O participante marca o vídeo como concluído. Se a regra de XP do vídeo não
 * exige validação, o XP entra uma única vez (origem video:<id>).
 */
export async function completeVideo(db: Db, actor: Actor, videoId: string) {
  authorize(actor, "planetary.member");
  if (!uuid.safeParse(videoId).success) throw new DomainError("not_found", "Vídeo não encontrado.");
  return db.transaction(async (tx) => {
    const [v] = await tx
      .select()
      .from(asteroidTrainingVideos)
      .where(and(eq(asteroidTrainingVideos.id, videoId), eq(asteroidTrainingVideos.published, true)));
    if (!v || !v.youtubeId) throw new DomainError("not_found", "Vídeo não encontrado.");
    await tx.insert(asteroidVideoProgress).values({ userId: actor.userId!, videoId }).onConflictDoNothing();
    let points = 0;
    if (v.xpRuleKey) {
      const [rule] = await tx.select().from(asteroidXpRules).where(eq(asteroidXpRules.key, v.xpRuleKey));
      if (rule && !rule.requiresValidation)
        points = await awardRuleXp(tx, { userId: actor.userId!, ruleKey: rule.key, source: `video:${videoId}` });
    }
    const achievements = await evaluateAchievements(tx, actor.userId!);
    return { points, achievements };
  });
}

// ---------------------------------------------------------------------------
// Plataformas (Estação de Análise)
// ---------------------------------------------------------------------------

export async function listPublishedPlatforms(db: Db) {
  return db
    .select()
    .from(asteroidPlatforms)
    .where(eq(asteroidPlatforms.published, true))
    .orderBy(asc(asteroidPlatforms.position), asc(asteroidPlatforms.name));
}

export async function listPlatformsForAdmin(db: Db, actor: Actor) {
  authorize(actor, "planetary.manage");
  return db.select().from(asteroidPlatforms).orderBy(asc(asteroidPlatforms.position), asc(asteroidPlatforms.name));
}

const platformSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(120, "Use no máximo 120 caracteres."),
  purpose: z.string().trim().max(2000, "Use no máximo 2.000 caracteres.").default(""),
  instructions: z.string().trim().max(5000, "Use no máximo 5.000 caracteres.").default(""),
  url: httpsUrl,
  position,
  published: z.boolean(),
});
export type PlatformInput = z.input<typeof platformSchema>;

export async function savePlatform(db: Db, actor: Actor, id: string | null, input: PlatformInput) {
  authorize(actor, "planetary.manage");
  const d = parseInput(platformSchema, input);
  if (id !== null && !uuid.safeParse(id).success) throw new DomainError("not_found", "Plataforma não encontrada.");
  const values = { ...d, url: d.url || null };
  return db.transaction(async (tx) => {
    const [row] = id
      ? await tx
          .update(asteroidPlatforms)
          .set(values)
          .where(eq(asteroidPlatforms.id, id))
          .returning({ id: asteroidPlatforms.id })
      : await tx.insert(asteroidPlatforms).values(values).returning({ id: asteroidPlatforms.id });
    if (!row) throw new DomainError("not_found", "Plataforma não encontrada.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: id ? "planetary.platform.update" : "planetary.platform.create",
      targetType: "asteroid_platform",
      targetId: row.id,
      details: { url: values.url, published: values.published },
    });
    return row.id;
  });
}

/** Troca (ou tira) o logo da plataforma. Devolve o caminho antigo, para apagar. */
export async function setPlatformLogo(db: Db, actor: Actor, id: string, path: string | null) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Plataforma não encontrada.");
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({ logoPath: asteroidPlatforms.logoPath })
      .from(asteroidPlatforms)
      .where(eq(asteroidPlatforms.id, id));
    if (!before) throw new DomainError("not_found", "Plataforma não encontrada.");
    await tx.update(asteroidPlatforms).set({ logoPath: path }).where(eq(asteroidPlatforms.id, id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: path ? "planetary.platform.logo_set" : "planetary.platform.logo_remove",
      targetType: "asteroid_platform",
      targetId: id,
    });
    return before.logoPath;
  });
}

export async function deletePlatform(db: Db, actor: Actor, id: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Plataforma não encontrada.");
  return db.transaction(async (tx) => {
    const [gone] = await tx
      .delete(asteroidPlatforms)
      .where(eq(asteroidPlatforms.id, id))
      .returning({ logoPath: asteroidPlatforms.logoPath });
    if (!gone) throw new DomainError("not_found", "Plataforma não encontrada.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.platform.delete",
      targetType: "asteroid_platform",
      targetId: id,
    });
    return gone.logoPath;
  });
}

// ---------------------------------------------------------------------------
// Imagens (logos e capas) no bucket privado `logos`, servidas pelo servidor
// ---------------------------------------------------------------------------

/**
 * A imagem pode ser mostrada? Só se for o logo do parceiro, o logo de uma
 * plataforma publicada ou a capa de um material publicado.
 */
export async function isPublicImage(db: Db, path: string): Promise<boolean> {
  if (!/^[A-Za-z0-9/_.-]{1,200}$/.test(path)) return false;
  const [s, p, r] = await Promise.all([
    db.select({ id: asteroidSettings.id }).from(asteroidSettings).where(eq(asteroidSettings.partnerLogoPath, path)),
    db
      .select({ id: asteroidPlatforms.id })
      .from(asteroidPlatforms)
      .where(and(eq(asteroidPlatforms.logoPath, path), eq(asteroidPlatforms.published, true))),
    db
      .select({ id: asteroidResources.id })
      .from(asteroidResources)
      .where(and(eq(asteroidResources.coverPath, path), eq(asteroidResources.published, true))),
  ]);
  return s.length + p.length + r.length > 0;
}

export function imageUrl(path: string | null): string | null {
  return path ? `/defesa-planetaria/imagem?p=${encodeURIComponent(path)}` : null;
}

// ---------------------------------------------------------------------------
// Biblioteca do Pesquisador
// ---------------------------------------------------------------------------

export async function listResourceCategories(db: Db) {
  return db
    .select()
    .from(asteroidResourceCategories)
    .orderBy(asc(asteroidResourceCategories.position), asc(asteroidResourceCategories.name));
}

export interface ResourceFilters {
  categoryId?: string;
  level?: string;
  campaignId?: string;
}

export async function listPublishedResources(db: Db, userId: string | null, f: ResourceFilters = {}) {
  const filters = [eq(asteroidResources.published, true)];
  if (f.categoryId && uuid.safeParse(f.categoryId).success)
    filters.push(eq(asteroidResources.categoryId, f.categoryId));
  if (f.level && (ASTEROID_RESOURCE_LEVELS as readonly string[]).includes(f.level))
    filters.push(eq(asteroidResources.level, f.level as (typeof ASTEROID_RESOURCE_LEVELS)[number]));
  if (f.campaignId && uuid.safeParse(f.campaignId).success)
    filters.push(eq(asteroidResources.campaignId, f.campaignId));
  const rows = await db
    .select({
      resource: asteroidResources,
      categoryName: asteroidResourceCategories.name,
      campaignTitle: asteroidCampaigns.title,
    })
    .from(asteroidResources)
    .innerJoin(asteroidResourceCategories, eq(asteroidResourceCategories.id, asteroidResources.categoryId))
    .leftJoin(asteroidCampaigns, eq(asteroidCampaigns.id, asteroidResources.campaignId))
    .where(and(...filters))
    .orderBy(asc(asteroidResourceCategories.position), desc(asteroidResources.publishedAt));
  const progress = userId
    ? await db
        .select({ id: asteroidResourceProgress.resourceId, completedAt: asteroidResourceProgress.completedAt })
        .from(asteroidResourceProgress)
        .where(eq(asteroidResourceProgress.userId, userId))
    : [];
  const map = new Map(progress.map((p) => [p.id, p]));
  return rows.map((r) => ({
    ...r,
    accessed: map.has(r.resource.id),
    completed: Boolean(map.get(r.resource.id)?.completedAt),
  }));
}

export async function listResourcesForAdmin(db: Db, actor: Actor) {
  authorize(actor, "planetary.manage");
  return db
    .select({
      resource: asteroidResources,
      categoryName: asteroidResourceCategories.name,
      campaignTitle: asteroidCampaigns.title,
    })
    .from(asteroidResources)
    .innerJoin(asteroidResourceCategories, eq(asteroidResourceCategories.id, asteroidResources.categoryId))
    .leftJoin(asteroidCampaigns, eq(asteroidCampaigns.id, asteroidResources.campaignId))
    .orderBy(asc(asteroidResourceCategories.position), desc(asteroidResources.createdAt));
}

export async function getResourceAdmin(db: Db, actor: Actor, id: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) return null;
  const [r] = await db.select().from(asteroidResources).where(eq(asteroidResources.id, id));
  return r ?? null;
}

const resourceSchema = z
  .object({
    categoryId: uuid,
    campaignId: z
      .string()
      .refine((v) => v === "" || uuid.safeParse(v).success, "Campanha inválida.")
      .default(""),
    title: z.string().trim().min(3, "Título muito curto.").max(200, "Use no máximo 200 caracteres."),
    description: z.string().trim().max(3000, "Use no máximo 3.000 caracteres.").default(""),
    level: z.enum(ASTEROID_RESOURCE_LEVELS, { error: "Escolha o nível." }),
    kind: z.enum(ASTEROID_RESOURCE_KINDS, { error: "Escolha o tipo." }),
    externalUrl: httpsUrl,
    published: z.boolean(),
    xpRuleKey,
  })
  .refine((v) => v.kind !== "link" || v.externalUrl !== "", {
    path: ["externalUrl"],
    message: "Informe o link do material.",
  });
export type ResourceInput = z.input<typeof resourceSchema>;

export async function saveResource(db: Db, actor: Actor, id: string | null, input: ResourceInput) {
  authorize(actor, "planetary.manage");
  const d = parseInput(resourceSchema, input);
  if (id !== null && !uuid.safeParse(id).success) throw new DomainError("not_found", "Material não encontrado.");
  const rule = await ensureRule(db, d.xpRuleKey);
  return db.transaction(async (tx) => {
    const [before] = id ? await tx.select().from(asteroidResources).where(eq(asteroidResources.id, id)) : [null];
    if (id && !before) throw new DomainError("not_found", "Material não encontrado.");
    if (d.published && d.kind === "file" && !before?.filePath)
      throw new DomainError(
        "no_file",
        "Envie o arquivo antes de publicar (salve como não publicado, envie e publique).",
      );
    const values = {
      categoryId: d.categoryId,
      campaignId: d.campaignId || null,
      title: d.title,
      description: d.description,
      level: d.level,
      kind: d.kind,
      externalUrl: d.kind === "link" ? d.externalUrl : null,
      published: d.published,
      publishedAt: d.published ? (before?.publishedAt ?? new Date()) : (before?.publishedAt ?? null),
      xpRuleKey: rule,
    };
    const [row] = id
      ? await tx
          .update(asteroidResources)
          .set(values)
          .where(eq(asteroidResources.id, id))
          .returning({ id: asteroidResources.id })
      : await tx
          .insert(asteroidResources)
          .values({ ...values, createdBy: actor.userId })
          .returning({ id: asteroidResources.id });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: id ? "planetary.resource.update" : "planetary.resource.create",
      targetType: "asteroid_resource",
      targetId: row!.id,
      details: { kind: d.kind, published: d.published },
    });
    return row!.id;
  });
}

/** Apaga o material; devolve os caminhos de arquivo e capa para remover do armazenamento. */
export async function deleteResource(db: Db, actor: Actor, id: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Material não encontrado.");
  return db.transaction(async (tx) => {
    const [gone] = await tx
      .delete(asteroidResources)
      .where(eq(asteroidResources.id, id))
      .returning({ filePath: asteroidResources.filePath, coverPath: asteroidResources.coverPath });
    if (!gone) throw new DomainError("not_found", "Material não encontrado.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.resource.delete",
      targetType: "asteroid_resource",
      targetId: id,
    });
    return gone;
  });
}

export async function setResourceCover(db: Db, actor: Actor, id: string, path: string | null) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Material não encontrado.");
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({ coverPath: asteroidResources.coverPath })
      .from(asteroidResources)
      .where(eq(asteroidResources.id, id));
    if (!before) throw new DomainError("not_found", "Material não encontrado.");
    await tx.update(asteroidResources).set({ coverPath: path }).where(eq(asteroidResources.id, id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: path ? "planetary.resource.cover_set" : "planetary.resource.cover_remove",
      targetType: "asteroid_resource",
      targetId: id,
    });
    return before.coverPath;
  });
}

export const RESOURCE_PATH_PREFIX = "defesa-planetaria";
const RESOURCE_PATH = /^defesa-planetaria\/[0-9a-f-]{36}\/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,90}$/;

/** Passo 1 do envio do arquivo: confere nome e tamanho e devolve o link assinado. */
export async function prepareResourceUpload(
  db: Db,
  storage: FileStorage,
  actor: Actor,
  input: { resourceId: string; fileName: string; size: number },
) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(input.resourceId).success) throw new DomainError("not_found", "Material não encontrado.");
  const [r] = await db
    .select({ id: asteroidResources.id, kind: asteroidResources.kind })
    .from(asteroidResources)
    .where(eq(asteroidResources.id, input.resourceId));
  if (!r) throw new DomainError("not_found", "Material não encontrado.");
  if (r.kind !== "file") throw new DomainError("invalid", "Este material é um link; mude o tipo para arquivo.");
  if (!typeFromName(input.fileName))
    throw new DomainError("type", "Tipo de arquivo não aceito. Vídeos entram só como link do YouTube.");
  if (!Number.isInteger(input.size) || input.size <= 0 || input.size > MAX_FILE_BYTES)
    throw new DomainError("size", "O arquivo passa de 50 MB.");
  const path = `${RESOURCE_PATH_PREFIX}/${r.id}/${randomUUID()}-${safeFileName(input.fileName)}`;
  const { signedUrl } = await storage.createUploadUrl(path);
  return { path, signedUrl };
}

/**
 * Passo 2: confere o conteúdo real e troca o arquivo do material (substituir).
 * Devolve o caminho antigo para apagar do armazenamento.
 */
export async function confirmResourceUpload(
  db: Db,
  storage: FileStorage,
  actor: Actor,
  input: { resourceId: string; path: string; originalName: string },
) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(input.resourceId).success) throw new DomainError("not_found", "Material não encontrado.");
  if (!RESOURCE_PATH.test(input.path) || !input.path.startsWith(`${RESOURCE_PATH_PREFIX}/${input.resourceId}/`))
    throw new DomainError("path", "Envio inválido.");
  const bytes = await storage.read(input.path);
  if (!bytes) throw new DomainError("missing", "O arquivo não chegou. Tente enviar de novo.");
  const check = checkFile(input.path, bytes);
  if (!check.ok) {
    await storage.remove([input.path]);
    throw new DomainError("invalid_file", check.reason);
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({ filePath: asteroidResources.filePath })
      .from(asteroidResources)
      .where(eq(asteroidResources.id, input.resourceId));
    if (!before) throw new DomainError("not_found", "Material não encontrado.");
    await tx
      .update(asteroidResources)
      .set({
        filePath: input.path,
        fileName: safeFileName(input.originalName),
        mimeType: check.type,
        sizeBytes: bytes.length,
      })
      .where(eq(asteroidResources.id, input.resourceId));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: before.filePath ? "planetary.resource.file_replace" : "planetary.resource.file_add",
      targetType: "asteroid_resource",
      targetId: input.resourceId,
      details: { type: check.type, size: bytes.length, sha256 },
    });
    return before.filePath;
  });
}

export function formatLabel(r: { kind: string; mimeType: string | null }): string {
  if (r.kind === "link") return "Link externo";
  const info = r.mimeType ? FILE_TYPE_INFO[r.mimeType as keyof typeof FILE_TYPE_INFO] : null;
  return info?.label ?? "Arquivo";
}

/**
 * Acesso a um material (download ou link): registra o acesso e devolve o destino.
 * Arquivos: link assinado de 60 s com o nome original.
 */
export async function openResource(db: Db, storage: FileStorage | null, actor: Actor, id: string) {
  authorize(actor, "planetary.member");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Material não encontrado.");
  const [r] = await db
    .select()
    .from(asteroidResources)
    .where(and(eq(asteroidResources.id, id), eq(asteroidResources.published, true)));
  if (!r) throw new DomainError("not_found", "Material não encontrado.");
  await db.insert(asteroidResourceProgress).values({ userId: actor.userId!, resourceId: r.id }).onConflictDoNothing();
  if (r.kind === "link") return r.externalUrl!;
  if (!r.filePath) throw new DomainError("not_found", "Arquivo ainda não enviado.");
  if (!storage) throw new DomainError("storage_unavailable", "Downloads indisponíveis neste ambiente.");
  return storage.downloadUrl(r.filePath, { expiresIn: 60, fileName: r.fileName ?? "material" });
}

/** O participante marca o material como estudado (XP quando a regra não exige validação). */
export async function completeResource(db: Db, actor: Actor, id: string) {
  authorize(actor, "planetary.member");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Material não encontrado.");
  return db.transaction(async (tx) => {
    const [r] = await tx
      .select()
      .from(asteroidResources)
      .where(and(eq(asteroidResources.id, id), eq(asteroidResources.published, true)));
    if (!r) throw new DomainError("not_found", "Material não encontrado.");
    const [p] = await tx
      .select()
      .from(asteroidResourceProgress)
      .where(and(eq(asteroidResourceProgress.userId, actor.userId!), eq(asteroidResourceProgress.resourceId, id)));
    if (!p) throw new DomainError("not_opened", "Abra o material antes de marcar como concluído.");
    if (!p.completedAt)
      await tx
        .update(asteroidResourceProgress)
        .set({ completedAt: new Date() })
        .where(and(eq(asteroidResourceProgress.userId, actor.userId!), eq(asteroidResourceProgress.resourceId, id)));
    let points = 0;
    if (r.xpRuleKey) {
      const [rule] = await tx.select().from(asteroidXpRules).where(eq(asteroidXpRules.key, r.xpRuleKey));
      if (rule && !rule.requiresValidation)
        points = await awardRuleXp(tx, { userId: actor.userId!, ruleKey: rule.key, source: `resource:${id}` });
    }
    await evaluateAchievements(tx, actor.userId!);
    return { points };
  });
}

export async function myResourceProgress(db: Db, userId: string) {
  const [[accessed], [completed]] = await Promise.all([
    db.select({ n: count() }).from(asteroidResourceProgress).where(eq(asteroidResourceProgress.userId, userId)),
    db
      .select({ n: count() })
      .from(asteroidResourceProgress)
      .where(and(eq(asteroidResourceProgress.userId, userId), isNotNull(asteroidResourceProgress.completedAt))),
  ]);
  return { accessed: accessed?.n ?? 0, completed: completed?.n ?? 0 };
}

// Categorias

const categorySchema = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(120, "Use no máximo 120 caracteres."),
  position,
});

export async function saveCategory(db: Db, actor: Actor, id: string | null, input: z.input<typeof categorySchema>) {
  authorize(actor, "planetary.manage");
  const d = parseInput(categorySchema, input);
  if (id !== null && !uuid.safeParse(id).success) throw new DomainError("not_found", "Categoria não encontrada.");
  await db.transaction(async (tx) => {
    const [clash] = await tx
      .select({ id: asteroidResourceCategories.id })
      .from(asteroidResourceCategories)
      .where(eq(asteroidResourceCategories.name, d.name));
    if (clash && clash.id !== id) throw new DomainError("conflict", "Já existe uma categoria com esse nome.");
    const [row] = id
      ? await tx
          .update(asteroidResourceCategories)
          .set(d)
          .where(eq(asteroidResourceCategories.id, id))
          .returning({ id: asteroidResourceCategories.id })
      : await tx.insert(asteroidResourceCategories).values(d).returning({ id: asteroidResourceCategories.id });
    if (!row) throw new DomainError("not_found", "Categoria não encontrada.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: id ? "planetary.category.update" : "planetary.category.create",
      targetType: "asteroid_resource_category",
      targetId: row.id,
    });
  });
}

export async function deleteCategory(db: Db, actor: Actor, id: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(id).success) throw new DomainError("not_found", "Categoria não encontrada.");
  await db.transaction(async (tx) => {
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(asteroidResources)
      .where(eq(asteroidResources.categoryId, id));
    if (n > 0) throw new DomainError("in_use", "A categoria tem materiais. Mova-os antes de apagar.");
    const gone = await tx
      .delete(asteroidResourceCategories)
      .where(eq(asteroidResourceCategories.id, id))
      .returning({ id: asteroidResourceCategories.id });
    if (gone.length === 0) throw new DomainError("not_found", "Categoria não encontrada.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.category.delete",
      targetType: "asteroid_resource_category",
      targetId: id,
    });
  });
}
