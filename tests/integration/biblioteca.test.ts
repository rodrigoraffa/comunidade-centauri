import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { MemoryStorage } from "@/adapters/storage/memory";
import { materials, memberships, notifications, platformRoles } from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import {
  confirmUpload,
  createMaterial,
  downloadLink,
  getMaterialPage,
  listPublished,
  listReviewQueue,
  prepareUpload,
  removeFile,
  reviewMaterial,
  setMaterialStatus,
  submitForReview,
  updateMaterial,
} from "@/modules/library";
import { ANONYMOUS, ForbiddenError } from "@/modules/permissions";
import { createAuthUser, createOrganization, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

const storage = new MemoryStorage();
const pdf = new TextEncoder().encode("%PDF-1.7\nconteúdo de teste");

async function admin() {
  const id = await createAuthUser(db);
  await db.insert(platformRoles).values({ userId: id, role: "centauri_admin" });
  return loadActor(db, id);
}

async function teacher() {
  const id = await createAuthUser(db);
  const org = await createOrganization(db, { type: "independent_group" });
  await db.insert(memberships).values({ organizationId: org, userId: id, role: "teacher", status: "active" });
  return loadActor(db, id);
}

const base = {
  kind: "library" as const,
  title: "Guia de observação da Lua",
  summary: "Roteiro para observar as fases da Lua com estudantes.",
  authorCredit: "Clube Centauri",
  license: "CC BY 4.0",
};

async function uploadPdf(actor: Awaited<ReturnType<typeof admin>>, materialId: string, name = "guia.pdf", bytes = pdf) {
  const prep = await prepareUpload(db, storage, actor, { materialId, fileName: name, size: bytes.length });
  storage.put(prep.path, bytes);
  return confirmUpload(db, storage, actor, { materialId, path: prep.path, originalName: name });
}

describe("biblioteca", () => {
  it("só professores, coordenadores, administradores institucionais e a administração criam materiais", async () => {
    await expect(createMaterial(db, ANONYMOUS, base)).rejects.toBeInstanceOf(ForbiddenError);
    const plain = await loadActor(db, await createAuthUser(db));
    await expect(createMaterial(db, plain, base)).rejects.toBeInstanceOf(ForbiddenError);
    await createMaterial(db, await teacher(), base);
  });

  it("vídeo só por YouTube; envio da comunidade não fica exclusivo para filiados", async () => {
    const t = await teacher();
    await expect(createMaterial(db, t, { ...base, videoUrl: "https://vimeo.com/1" })).rejects.toThrow(/Verifique/);
    const m = await createMaterial(db, t, { ...base, access: "affiliates", videoUrl: "https://youtu.be/dQw4w9WgXcQ" });
    const [row] = await db.select().from(materials).where(eq(materials.id, m.id));
    expect(row?.access).toBe("registered");
  });

  it("fluxo de curadoria: rascunho, envio, revisão por outra pessoa, publicação e aviso", async () => {
    const t = await teacher();
    const m = await createMaterial(db, t, base);
    // Rascunho não aparece para o público.
    expect(await getMaterialPage(db, ANONYMOUS, m.slug)).toBeNull();
    await expect(submitForReview(db, t, m.id)).rejects.toThrow(/Anexe/);
    await uploadPdf(t, m.id);
    await submitForReview(db, t, m.id);
    // Em revisão, quem enviou não altera.
    await expect(updateMaterial(db, t, m.id, { ...base, title: "Outro título" })).rejects.toThrow(/revisão/);
    const a = await admin();
    expect((await listReviewQueue(db, a)).map((r) => r.id)).toContain(m.id);
    await expect(reviewMaterial(db, a, { id: m.id, approve: false })).rejects.toThrow(/ajustado/);
    await reviewMaterial(db, a, { id: m.id, approve: false, note: "Inclua a fonte das imagens." });
    await updateMaterial(db, t, m.id, { ...base, summary: "Roteiro revisado para observar as fases da Lua." });
    await submitForReview(db, t, m.id);
    await reviewMaterial(db, a, { id: m.id, approve: true });
    const page = await getMaterialPage(db, ANONYMOUS, m.slug);
    expect(page?.material.status).toBe("published");
    expect((await listPublished(db, { q: "fases da Lua" })).map((r) => r.id)).toContain(m.id);
    const notes = await db.select().from(notifications).where(eq(notifications.userId, t.userId!));
    expect(notes.filter((n) => n.kind === "material.review")).toHaveLength(2);
  });

  it("quem enviou não revisa o próprio material", async () => {
    const a = await admin();
    const t = await teacher();
    const m = await createMaterial(db, t, base);
    await uploadPdf(t, m.id);
    await submitForReview(db, t, m.id);
    await db.update(materials).set({ submittedBy: a.userId }).where(eq(materials.id, m.id));
    await expect(reviewMaterial(db, a, { id: m.id, approve: true })).rejects.toThrow(/Outra pessoa/);
  });

  it("arquivo com conteúdo disfarçado é recusado e apagado", async () => {
    const a = await admin();
    const m = await createMaterial(db, a, base);
    await expect(prepareUpload(db, storage, a, { materialId: m.id, fileName: "aula.mp4", size: 10 })).rejects.toThrow(
      /YouTube/,
    );
    await expect(
      prepareUpload(db, storage, a, { materialId: m.id, fileName: "x.pdf", size: 51 * 1024 * 1024 }),
    ).rejects.toThrow(/50 MB/);
    const prep = await prepareUpload(db, storage, a, { materialId: m.id, fileName: "falso.pdf", size: 20 });
    storage.put(prep.path, new TextEncoder().encode("<script>alert(1)</script>"));
    await expect(
      confirmUpload(db, storage, a, { materialId: m.id, path: prep.path, originalName: "falso.pdf" }),
    ).rejects.toThrow(/não corresponde/);
    expect(storage.files.has(prep.path)).toBe(false);
    // Caminho fora do material é recusado.
    const other = await createMaterial(db, a, base);
    await expect(
      confirmUpload(db, storage, a, { materialId: other.id, path: prep.path, originalName: "x.pdf" }),
    ).rejects.toThrow(/inválido/);
  });

  it("download respeita o nível de acesso", async () => {
    const a = await admin();
    const m = await createMaterial(db, a, { ...base, access: "registered" });
    const file = await uploadPdf(a, m.id);
    // Rascunho: visitante nem encontra.
    await expect(downloadLink(db, storage, ANONYMOUS, file.id)).rejects.toThrow(/não encontrado/);
    await setMaterialStatus(db, a, { id: m.id, status: "published" });
    await expect(downloadLink(db, storage, ANONYMOUS, file.id)).rejects.toBeInstanceOf(ForbiddenError);
    const user = await loadActor(db, await createAuthUser(db));
    expect(await downloadLink(db, storage, user, file.id)).toMatch(/^memory:\/\/download\//);
    const exclusive = await createMaterial(db, a, { ...base, access: "affiliates" });
    const f2 = await uploadPdf(a, exclusive.id);
    await setMaterialStatus(db, a, { id: exclusive.id, status: "published" });
    // Sem filiação (Fase 5), cadastrado não baixa material exclusivo.
    await expect(downloadLink(db, storage, user, f2.id)).rejects.toBeInstanceOf(ForbiddenError);
    await removeFile(db, storage, a, f2.id);
  });
});
