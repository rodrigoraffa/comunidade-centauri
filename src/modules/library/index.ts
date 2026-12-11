import { createHash, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { FileStorage } from "@/adapters/storage/types";
import type { Db } from "@/lib/db";
import { materialCategories, materialFiles, materials, profiles } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { notify, platformTeamIds } from "@/modules/notifications";
import { authorize, can, type Actor } from "@/modules/permissions";
import { checkFile, MAX_FILE_BYTES, safeFileName, typeFromName, youTubeId } from "./file-types";

export * from "./file-types";
export * from "./resources";

export const ACCESS_LABELS = {
  public: "Público",
  registered: "Para cadastrados",
  affiliates: "Exclusivo para Membros Apoiadores e filiados",
} as const;

export const KIND_LABELS = { library: "Biblioteca", maker: "Makers" } as const;

export const STATUS_LABELS = {
  draft: "Rascunho",
  submitted: "Em revisão",
  published: "Publicado",
  rejected: "Devolvido para ajustes",
  archived: "Arquivado",
} as const;

/** Licenças sugeridas (a pessoa pode escrever outra). */
export const SUGGESTED_LICENSES = [
  "CC BY 4.0",
  "CC BY-SA 4.0",
  "CC BY-NC 4.0",
  "CC BY-NC-SA 4.0",
  "Todos os direitos reservados (uso educacional autorizado)",
] as const;

const MAX_FILES_PER_MATERIAL = 20;
const DOWNLOAD_LINK_SECONDS = 60;

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

export function materialSlug(title: string): string {
  const base = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/g, "");
  return base.length >= 3 ? base : `material-${base || "novo"}`;
}

async function uniqueSlug(db: Db, title: string) {
  const base = materialSlug(title);
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const [row] = await db.select({ id: materials.id }).from(materials).where(eq(materials.slug, candidate)).limit(1);
    if (!row) return candidate;
  }
  return `${base}-${randomUUID().slice(0, 6)}`;
}

const isEditor = (actor: Actor) => can(actor, "material.approve");

type MaterialRow = typeof materials.$inferSelect;

/** Quem pode alterar: administração sempre; quem enviou, enquanto não está em revisão nem publicado. */
function canEditMaterial(actor: Actor, m: MaterialRow) {
  if (isEditor(actor)) return true;
  return (
    actor.userId !== null &&
    actor.status === "active" &&
    m.submittedBy === actor.userId &&
    (m.status === "draft" || m.status === "rejected")
  );
}

/** Quem vê a página: publicado para todos; o resto só para quem enviou e para a administração. */
function canViewMaterial(actor: Actor, m: MaterialRow) {
  if (m.status === "published") return true;
  return isEditor(actor) || (actor.userId !== null && m.submittedBy === actor.userId);
}

/**
 * Projetos Makers publicados são da área do Membro Apoiador (D-039): os demais veem título, resumo e
 * créditos, mas não o passo a passo, a lista de materiais, o vídeo nem os arquivos. Quem enviou e a
 * equipe de revisão continuam vendo tudo.
 */
function makerLocked(actor: Actor, m: MaterialRow) {
  return m.kind === "maker" && !canEditMaterial(actor, m) && !can(actor, "supporter.area.view");
}

async function loadMaterial(db: Db, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw new DomainError("not_found", "Material não encontrado.");
  const [m] = await db.select().from(materials).where(eq(materials.id, id)).limit(1);
  if (!m) throw new DomainError("not_found", "Material não encontrado.");
  return m;
}

async function requireEditable(db: Db, actor: Actor, id: string) {
  const m = await loadMaterial(db, id);
  if (!canEditMaterial(actor, m)) {
    throw new DomainError(
      "not_editable",
      m.status === "submitted"
        ? "O material está em revisão e não pode ser alterado agora."
        : "Você não pode alterar este material.",
    );
  }
  return m;
}

// ---------------------------------------------------------------------------
// Consulta
// ---------------------------------------------------------------------------

export async function listCategories(db: Db) {
  return db.select().from(materialCategories).orderBy(asc(materialCategories.position));
}

export interface ListFilters {
  kind?: "library" | "maker";
  q?: string;
  category?: string;
  access?: "public" | "registered" | "affiliates";
  level?: string;
  featuredOnly?: boolean;
  limit?: number;
}

/** Materiais publicados (os dados de catálogo são públicos; o download segue o nível de acesso). */
export async function listPublished(db: Db, f: ListFilters = {}) {
  const filters = [eq(materials.status, "published")];
  if (f.kind) filters.push(eq(materials.kind, f.kind));
  if (f.access) filters.push(eq(materials.access, f.access));
  if (f.featuredOnly) filters.push(eq(materials.featured, true));
  if (f.level) filters.push(ilike(materials.educationLevel, `%${escapeLike(f.level)}%`));
  if (f.category) filters.push(eq(materialCategories.slug, f.category));
  if (f.q) {
    const p = `%${escapeLike(f.q.slice(0, 100))}%`;
    filters.push(
      or(
        ilike(materials.title, p),
        ilike(materials.summary, p),
        ilike(materials.olympiad, p),
        sql`exists (select 1 from unnest(${materials.tags}) t where t ilike ${p})`,
      )!,
    );
  }
  return db
    .select({
      id: materials.id,
      kind: materials.kind,
      slug: materials.slug,
      title: materials.title,
      summary: materials.summary,
      access: materials.access,
      educationLevel: materials.educationLevel,
      featured: materials.featured,
      publishedAt: materials.publishedAt,
      category: materialCategories.name,
      fileTypes: sql<
        string[]
      >`coalesce((select array_agg(distinct mf.file_type) from public.material_files mf where mf.material_id = ${materials.id}), '{}')`,
    })
    .from(materials)
    .leftJoin(materialCategories, eq(materialCategories.id, materials.categoryId))
    .where(and(...filters))
    .orderBy(desc(materials.featured), desc(materials.publishedAt))
    .limit(Math.min(f.limit ?? 60, 200));
}

function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Página do material com o que o ator pode fazer. */
export async function getMaterialPage(db: Db, actor: Actor, slug: string) {
  const [m] = await db.select().from(materials).where(eq(materials.slug, slug)).limit(1);
  if (!m || !canViewMaterial(actor, m)) return null;
  const locked = makerLocked(actor, m);
  const [category, files, submitter] = await Promise.all([
    m.categoryId
      ? db
          .select({ name: materialCategories.name, slug: materialCategories.slug })
          .from(materialCategories)
          .where(eq(materialCategories.id, m.categoryId))
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
    db
      .select({
        id: materialFiles.id,
        originalName: materialFiles.originalName,
        fileType: materialFiles.fileType,
        sizeBytes: materialFiles.sizeBytes,
      })
      .from(materialFiles)
      .where(eq(materialFiles.materialId, m.id))
      .orderBy(asc(materialFiles.createdAt)),
    m.submittedBy
      ? db
          .select({ name: profiles.displayName })
          .from(profiles)
          .where(eq(profiles.id, m.submittedBy))
          .then((r) => r[0]?.name ?? null)
      : Promise.resolve(null),
  ]);
  return {
    material: locked ? { ...m, body: null, billOfMaterials: null, videoUrl: null } : m,
    category,
    files: locked ? [] : files,
    submitter,
    videoId: !locked && m.videoUrl ? youTubeId(m.videoUrl) : null,
    /** Projeto Makers fechado para quem não é Membro Apoiador. */
    locked,
    can: {
      download: !locked && can(actor, "material.download", { kind: "material", access: m.access }),
      edit: canEditMaterial(actor, m),
      review: isEditor(actor),
      submit: canEditMaterial(actor, m) && !isEditor(actor),
    },
  };
}

export async function listReviewQueue(db: Db, actor: Actor) {
  authorize(actor, "material.approve");
  return db
    .select({
      id: materials.id,
      slug: materials.slug,
      title: materials.title,
      kind: materials.kind,
      updatedAt: materials.updatedAt,
      submitter: profiles.displayName,
    })
    .from(materials)
    .leftJoin(profiles, eq(profiles.id, materials.submittedBy))
    .where(eq(materials.status, "submitted"))
    .orderBy(asc(materials.updatedAt));
}

/** Todos os materiais, para a administração. */
export async function listAllForAdmin(db: Db, actor: Actor) {
  authorize(actor, "material.approve");
  return db
    .select({
      id: materials.id,
      slug: materials.slug,
      title: materials.title,
      kind: materials.kind,
      status: materials.status,
      access: materials.access,
      featured: materials.featured,
      updatedAt: materials.updatedAt,
    })
    .from(materials)
    .orderBy(desc(materials.updatedAt))
    .limit(200);
}

export async function listMySubmissions(db: Db, actor: Actor) {
  if (!actor.userId) return [];
  return db
    .select({
      id: materials.id,
      slug: materials.slug,
      title: materials.title,
      kind: materials.kind,
      status: materials.status,
      reviewNote: materials.reviewNote,
      updatedAt: materials.updatedAt,
    })
    .from(materials)
    .where(eq(materials.submittedBy, actor.userId))
    .orderBy(desc(materials.updatedAt));
}

/** Pode criar material: administração (publica direto) ou quem tem material.submit (passa por revisão). */
export function canCreateMaterial(actor: Actor) {
  return can(actor, "material.submit") || isEditor(actor);
}

// ---------------------------------------------------------------------------
// Criação e edição
// ---------------------------------------------------------------------------

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${max.toLocaleString("pt-BR")} caracteres.`)
    .optional()
    .transform((v) => v || null);

const materialFields = z.object({
  kind: z.enum(["library", "maker"]),
  title: z.string().trim().min(3, "Informe o título.").max(160, "Use no máximo 160 caracteres."),
  summary: z
    .string()
    .trim()
    .min(10, "Escreva um resumo de pelo menos 10 caracteres.")
    .max(600, "Use no máximo 600 caracteres."),
  body: optionalText(20000),
  billOfMaterials: optionalText(5000),
  categoryId: z
    .string()
    .uuid("Escolha uma categoria.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  educationLevel: optionalText(80),
  olympiad: optionalText(80),
  tags: z
    .string()
    .optional()
    .transform((v) =>
      [
        ...new Set(
          (v ?? "")
            .split(",")
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean),
        ),
      ]
        .slice(0, 15)
        .map((t) => t.slice(0, 40)),
    ),
  access: z.enum(["public", "registered", "affiliates"]).default("public"),
  authorCredit: z.string().trim().min(2, "Informe a autoria.").max(200),
  license: z.string().trim().min(2, "Informe a licença de uso.").max(120),
  videoUrl: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || null)
    .refine(
      (v) => v === null || youTubeId(v) !== null,
      "Vídeos só por link do YouTube (https://www.youtube.com/watch?v=… ou https://youtu.be/…).",
    ),
});

export type MaterialInput = z.input<typeof materialFields>;

export async function createMaterial(db: Db, actor: Actor, input: MaterialInput) {
  if (!canCreateMaterial(actor)) authorize(actor, "material.submit");
  const data = parseInput(materialFields, input);
  // Só a administração define acesso exclusivo; envios da comunidade começam públicos.
  const access = isEditor(actor) ? data.access : data.access === "affiliates" ? "registered" : data.access;
  return db.transaction(async (tx) => {
    const slug = await uniqueSlug(tx, data.title);
    const [created] = await tx
      .insert(materials)
      .values({
        ...data,
        access,
        categoryId: data.categoryId ?? null,
        slug,
        status: "draft",
        submittedBy: actor.userId,
      })
      .returning({ id: materials.id, slug: materials.slug });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "material.create",
      targetType: "material",
      targetId: created!.id,
    });
    return created!;
  });
}

export async function updateMaterial(db: Db, actor: Actor, id: string, input: MaterialInput) {
  const m = await requireEditable(db, actor, id);
  const data = parseInput(materialFields, input);
  const access = isEditor(actor) ? data.access : data.access === "affiliates" ? m.access : data.access;
  await db.transaction(async (tx) => {
    await tx
      .update(materials)
      .set({ ...data, access, categoryId: data.categoryId ?? null })
      .where(eq(materials.id, m.id));
    await recordAudit(tx, { actorId: actor.userId, action: "material.update", targetType: "material", targetId: m.id });
  });
  return { slug: m.slug };
}

/** Quem enviou manda para revisão da equipe Centauri. */
export async function submitForReview(db: Db, actor: Actor, id: string) {
  const m = await requireEditable(db, actor, id);
  if (isEditor(actor)) throw new DomainError("editor", "A administração publica direto, sem revisão.");
  const [files] = await db.select({ n: count() }).from(materialFiles).where(eq(materialFiles.materialId, m.id));
  if ((files?.n ?? 0) === 0 && !m.videoUrl && !m.body) {
    throw new DomainError("empty", "Anexe pelo menos um arquivo, um vídeo ou escreva as instruções antes de enviar.");
  }
  await db.transaction(async (tx) => {
    await tx.update(materials).set({ status: "submitted", reviewNote: null }).where(eq(materials.id, m.id));
    await recordAudit(tx, { actorId: actor.userId, action: "material.submit", targetType: "material", targetId: m.id });
    await notify(
      tx,
      await platformTeamIds(tx, ["centauri_admin", "super_admin"]),
      { kind: "material.submitted", title: `Material para revisão: ${m.title}`, link: "/admin/biblioteca" },
      actor.userId,
    );
  });
}

const reviewSchema = z.object({
  id: z.string().uuid(),
  approve: z.boolean(),
  note: z.string().trim().max(1000).optional(),
  access: z.enum(["public", "registered", "affiliates"]).optional(),
});

/** Revisão editorial: publicar ou devolver com orientação. */
export async function reviewMaterial(db: Db, actor: Actor, input: z.input<typeof reviewSchema>) {
  authorize(actor, "material.approve");
  const data = parseInput(reviewSchema, input);
  if (!data.approve && !data.note) throw new DomainError("note_required", "Explique o que precisa ser ajustado.");
  const m = await loadMaterial(db, data.id);
  if (m.status !== "submitted") throw new DomainError("not_submitted", "Este material não está aguardando revisão.");
  if (m.submittedBy === actor.userId)
    throw new DomainError("conflict", "Outra pessoa da equipe precisa revisar o seu envio.");
  await db.transaction(async (tx) => {
    await tx
      .update(materials)
      .set({
        status: data.approve ? "published" : "rejected",
        access: data.access ?? m.access,
        reviewNote: data.note ?? null,
        reviewedBy: actor.userId,
        reviewedAt: new Date(),
        publishedAt: data.approve ? new Date() : m.publishedAt,
      })
      .where(eq(materials.id, m.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: data.approve ? "material.approve" : "material.reject",
      targetType: "material",
      targetId: m.id,
    });
    await notify(tx, [m.submittedBy], {
      kind: "material.review",
      title: data.approve ? `Seu material "${m.title}" foi publicado` : `Seu material "${m.title}" precisa de ajustes`,
      body: data.note,
      link: `/biblioteca/${m.slug}`,
    });
  });
}

const statusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["draft", "published", "archived"]),
});

/** Administração publica, arquiva ou volta a rascunho materiais próprios ou já revisados. */
export async function setMaterialStatus(db: Db, actor: Actor, input: z.input<typeof statusSchema>) {
  authorize(actor, "material.approve");
  const data = parseInput(statusSchema, input);
  const m = await loadMaterial(db, data.id);
  if (m.status === "submitted")
    throw new DomainError("in_review", "Use a revisão para materiais enviados pela comunidade.");
  if (data.status === "published") {
    const [files] = await db.select({ n: count() }).from(materialFiles).where(eq(materialFiles.materialId, m.id));
    if ((files?.n ?? 0) === 0 && !m.videoUrl && !m.body) {
      throw new DomainError("empty", "Anexe um arquivo, um vídeo ou escreva o conteúdo antes de publicar.");
    }
  }
  await db.transaction(async (tx) => {
    await tx
      .update(materials)
      .set({
        status: data.status,
        publishedAt: data.status === "published" ? (m.publishedAt ?? new Date()) : m.publishedAt,
      })
      .where(eq(materials.id, m.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: `material.${data.status}`,
      targetType: "material",
      targetId: m.id,
    });
  });
}

export async function setMaterialFeatured(db: Db, actor: Actor, id: string, featured: boolean) {
  authorize(actor, "material.approve");
  const m = await loadMaterial(db, id);
  await db.transaction(async (tx) => {
    await tx.update(materials).set({ featured }).where(eq(materials.id, m.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: featured ? "material.feature" : "material.unfeature",
      targetType: "material",
      targetId: m.id,
    });
  });
}

// ---------------------------------------------------------------------------
// Arquivos: envio direto ao armazenamento com verificação no servidor
// ---------------------------------------------------------------------------

const prepareSchema = z.object({
  materialId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(200),
  size: z.number().int().positive(),
});

/** Passo 1: valida e devolve a URL assinada para o navegador enviar o arquivo. */
export async function prepareUpload(db: Db, storage: FileStorage, actor: Actor, input: z.input<typeof prepareSchema>) {
  const data = parseInput(prepareSchema, input);
  const m = await requireEditable(db, actor, data.materialId);
  if (!typeFromName(data.fileName)) {
    throw new DomainError("type", "Tipo de arquivo não aceito. Vídeos entram só como link do YouTube.");
  }
  if (data.size > MAX_FILE_BYTES) throw new DomainError("size", "O arquivo passa de 50 MB.");
  const [files] = await db.select({ n: count() }).from(materialFiles).where(eq(materialFiles.materialId, m.id));
  if ((files?.n ?? 0) >= MAX_FILES_PER_MATERIAL) {
    throw new DomainError("too_many", `Cada material aceita até ${MAX_FILES_PER_MATERIAL} arquivos.`);
  }
  const path = `${m.id}/${randomUUID()}-${safeFileName(data.fileName)}`;
  const { signedUrl, token } = await storage.createUploadUrl(path);
  return { path, signedUrl, token };
}

const confirmSchema = z.object({
  materialId: z.string().uuid(),
  path: z.string().max(400),
  originalName: z.string().trim().min(1).max(200),
});

const PATH_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,90}$/;

/** Passo 2: confere o conteúdo enviado (tipo real, tamanho) e registra. Se não passar, apaga. */
export async function confirmUpload(db: Db, storage: FileStorage, actor: Actor, input: z.input<typeof confirmSchema>) {
  const data = parseInput(confirmSchema, input);
  const m = await requireEditable(db, actor, data.materialId);
  if (!PATH_PATTERN.test(data.path) || !data.path.startsWith(`${m.id}/`)) {
    throw new DomainError("path", "Envio inválido.");
  }
  const bytes = await storage.read(data.path);
  if (!bytes) throw new DomainError("missing", "O arquivo não chegou. Tente enviar de novo.");
  const check = checkFile(data.path, bytes);
  if (!check.ok) {
    await storage.remove([data.path]);
    throw new DomainError("invalid_file", check.reason);
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return db.transaction(async (tx) => {
    const [file] = await tx
      .insert(materialFiles)
      .values({
        materialId: m.id,
        storagePath: data.path,
        originalName: safeFileName(data.originalName),
        fileType: check.type,
        sizeBytes: bytes.length,
        sha256,
        uploadedBy: actor.userId,
      })
      .returning({ id: materialFiles.id });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "material.file_add",
      targetType: "material",
      targetId: m.id,
      details: { type: check.type, size: bytes.length },
    });
    return file!;
  });
}

export async function removeFile(db: Db, storage: FileStorage, actor: Actor, fileId: string) {
  if (!z.string().uuid().safeParse(fileId).success) throw new DomainError("not_found", "Arquivo não encontrado.");
  const [f] = await db.select().from(materialFiles).where(eq(materialFiles.id, fileId)).limit(1);
  if (!f) throw new DomainError("not_found", "Arquivo não encontrado.");
  await requireEditable(db, actor, f.materialId);
  await db.transaction(async (tx) => {
    await tx.delete(materialFiles).where(eq(materialFiles.id, f.id));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "material.file_remove",
      targetType: "material",
      targetId: f.materialId,
    });
  });
  await storage.remove([f.storagePath]);
}

/** Link de download assinado (60 s), conforme o nível de acesso do material. */
export async function downloadLink(db: Db, storage: FileStorage, actor: Actor, fileId: string) {
  if (!z.string().uuid().safeParse(fileId).success) throw new DomainError("not_found", "Arquivo não encontrado.");
  const [row] = await db
    .select({ file: materialFiles, material: materials })
    .from(materialFiles)
    .innerJoin(materials, eq(materials.id, materialFiles.materialId))
    .where(eq(materialFiles.id, fileId))
    .limit(1);
  if (!row || !canViewMaterial(actor, row.material)) throw new DomainError("not_found", "Arquivo não encontrado.");
  if (row.material.status === "published") {
    authorize(actor, "material.download", { kind: "material", access: row.material.access });
    if (makerLocked(actor, row.material)) authorize(actor, "supporter.area.view");
  }
  return storage.downloadUrl(row.file.storagePath, {
    expiresIn: DOWNLOAD_LINK_SECONDS,
    fileName: row.file.originalName,
  });
}

/** Contagens para o painel. */
export async function libraryStats(db: Db) {
  const rows = await db
    .select({ status: materials.status, n: count() })
    .from(materials)
    .where(inArray(materials.status, ["published", "submitted"]))
    .groupBy(materials.status);
  return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Partial<Record<"published" | "submitted", number>>;
}

/**
 * Materiais publicados para as categorias pedidas (Assistente de Criação de
 * Clubes). Prioriza os do nível escolar informado e os destacados.
 */
export async function recommendMaterials(
  db: Db,
  q: { categories: readonly string[]; level: string | null; limit?: number },
) {
  if (q.categories.length === 0) return [];
  const levelMatch = q.level
    ? sql<number>`case when ${materials.educationLevel} ilike ${`%${escapeLike(q.level)}%`} then 1 else 0 end`
    : sql<number>`0`;
  return db
    .select({
      kind: materials.kind,
      slug: materials.slug,
      title: materials.title,
      summary: materials.summary,
      category: materialCategories.name,
      educationLevel: materials.educationLevel,
    })
    .from(materials)
    .innerJoin(materialCategories, eq(materialCategories.id, materials.categoryId))
    .where(and(eq(materials.status, "published"), inArray(materialCategories.slug, [...q.categories])))
    .orderBy(desc(levelMatch), desc(materials.featured), desc(materials.publishedAt))
    .limit(Math.min(q.limit ?? 8, 20));
}
