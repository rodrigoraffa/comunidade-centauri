import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import {
  auditLog,
  forumCategories,
  memberships,
  moderationActions,
  notifications,
  organizations,
  platformRoles,
  posts,
  profiles,
  reports,
  topics,
} from "@/lib/db/schema";
import { MemoryStorage } from "@/adapters/storage/memory";
import { ValidationError } from "@/lib/errors";
import { loadActor } from "@/modules/accounts";
import {
  createPrivateForum,
  createPublicForum,
  createTopic,
  deleteOwnPost,
  editPost,
  getTopic,
  listTopics,
  replyToTopic,
} from "@/modules/forums";
import { createReport, listQueue, resolveReports, suspendUser, warnUser } from "@/modules/moderation";
import { listNotifications, markAllRead, unreadCount } from "@/modules/notifications";
import {
  acceptInvitation,
  createClub,
  createIndependentGroup,
  createInvitation,
  getOrganizationLogo,
  getOrganizationPage,
  leaveOrganization,
  listPublicOrganizations,
  listMembers,
  removeMember,
  removeOrganizationLogo,
  requestMembership,
  requestSchool,
  reviewMembership,
  reviewSchool,
  setMemberRole,
  setOrganizationLogo,
  setSuperclub,
} from "@/modules/organizations";
import { ANONYMOUS, ForbiddenError } from "@/modules/permissions";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

// D-043: só a administração cria organizações diretamente; o responsável vira administrador.
let staffId: string | undefined;
async function staff() {
  staffId ??= await createAuthUser(db);
  await db.insert(platformRoles).values({ userId: staffId, role: "centauri_admin" }).onConflictDoNothing();
  return loadActor(db, staffId);
}
const groupLedBy = async (
  leaderId: string,
  input: Parameters<typeof createIndependentGroup>[2],
  logo?: Parameters<typeof createIndependentGroup>[3],
) => createIndependentGroup(db, await staff(), input, logo, { leaderId });
const schoolLedBy = async (leaderId: string, input: Parameters<typeof requestSchool>[2]) =>
  requestSchool(db, await staff(), input, { leaderId });

async function user(role?: "moderator" | "centauri_admin" | "super_admin", name?: string) {
  const id = await createAuthUser(db, { displayName: name });
  if (role) await db.insert(platformRoles).values({ userId: id, role });
  return id;
}
const actorOf = (id: string) => loadActor(db, id);
const emailOf = (id: string) => `teste-${id}@exemplo.test`;

async function membershipOf(orgId: string, userId: string) {
  const [m] = await db
    .select()
    .from(memberships)
    .where(and(eq(memberships.organizationId, orgId), eq(memberships.userId, userId)));
  return m;
}

async function publicForum() {
  const admin = await actorOf(await user("centauri_admin"));
  const [cat] = await db.select().from(forumCategories).limit(1);
  return createPublicForum(db, admin, { name: `Fórum ${Date.now()}`, categoryId: cat!.id });
}

describe("organizações", () => {
  it("só a administração cria organização direto; o responsável indicado vira administrador (D-043)", async () => {
    const id = await user();
    const org = await groupLedBy(id, { name: "Grupo Órion de Testes" });
    expect(org.slug).toMatch(/^grupo-orion-de-testes/);
    expect((await membershipOf(org.id, id))?.role).toBe("group_admin");
    await expect(createIndependentGroup(db, ANONYMOUS, { name: "Sem conta" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(createIndependentGroup(db, await actorOf(id), { name: "Grupo Livre" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(requestSchool(db, await actorOf(id), { name: "Escola Livre" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("escola fica pendente até a administração aprovar; INEP não se repete", async () => {
    const requester = await user();
    const inep = String(Math.floor(10_000_000 + Math.random() * 89_999_999));
    const school = await schoolLedBy(requester, { name: "Escola Estadual Teste", inepCode: inep });
    const [row] = await db.select().from(organizations).where(eq(organizations.id, school.id));
    expect(row?.status).toBe("pending");
    // Pendente: não aparece para visitantes.
    expect(await getOrganizationPage(db, ANONYMOUS, school.slug)).toBeNull();
    await expect(schoolLedBy(await user(), { name: "Outra", inepCode: inep })).rejects.toThrow(/INEP/);
    // Clube só depois da aprovação.
    await expect(createClub(db, await actorOf(requester), { schoolId: school.id, name: "Clube Cedo" })).rejects.toThrow(
      /aprovada/,
    );
    // Só administração Centauri aprova.
    await expect(
      reviewSchool(db, await actorOf(requester), { organizationId: school.id, approve: true }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    const admin = await actorOf(await user("centauri_admin"));
    await expect(reviewSchool(db, admin, { organizationId: school.id, approve: false })).rejects.toThrow(/motivo/);
    await reviewSchool(db, admin, { organizationId: school.id, approve: true });
    const page = await getOrganizationPage(db, ANONYMOUS, school.slug);
    expect(page?.org.status).toBe("active");
    const club = await createClub(db, await actorOf(requester), { schoolId: school.id, name: "Clube de Astronomia" });
    const clubPage = await getOrganizationPage(db, await actorOf(requester), club.slug);
    expect(clubPage?.parent?.slug).toBe(school.slug);
    // Administrador institucional herda gestão no clube.
    expect(clubPage?.can.manage).toBe(true);
    const notes = await listNotifications(db, await actorOf(requester));
    expect(notes.some((n) => n.kind === "school.review")).toBe(true);
  });

  it("página pública mostra só responsáveis adultos e contagem, não a lista de participantes", async () => {
    const adminId = await user(undefined, "Responsável Visível");
    const org = await groupLedBy(adminId, { name: "Grupo Página Pública" });
    const memberId = await user(undefined, "Participante Discreto");
    await requestMembership(db, await actorOf(memberId), org.id);
    const m = await membershipOf(org.id, memberId);
    await reviewMembership(db, await actorOf(adminId), { membershipId: m!.id, approve: true });
    const page = await getOrganizationPage(db, ANONYMOUS, org.slug);
    expect(page?.responsible.map((r) => r.name)).toEqual(["Responsável Visível"]);
    expect(page?.memberCount).toBe(2);
    expect(page?.can.seeMembers).toBe(false);
    await expect(listMembers(db, ANONYMOUS, org.id)).rejects.toBeInstanceOf(ForbiddenError);
    const list = await listMembers(db, await actorOf(memberId), org.id);
    expect(list.rows).toHaveLength(2);
    expect(list.isManager).toBe(false);
  });

  it("pedido de entrada, aprovação, papel, remoção e saída", async () => {
    const adminId = await user();
    const org = await groupLedBy(adminId, { name: "Grupo Participantes" });
    const admin = await actorOf(adminId);
    const a = await user();
    await requestMembership(db, await actorOf(a), org.id);
    await expect(requestMembership(db, await actorOf(a), org.id)).rejects.toThrow(/análise/);
    const pending = await membershipOf(org.id, a);
    expect(pending?.status).toBe("pending");
    // Participante comum não aprova.
    await expect(
      reviewMembership(db, await actorOf(await user()), { membershipId: pending!.id, approve: true }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await reviewMembership(db, admin, { membershipId: pending!.id, approve: true });
    await expect(setMemberRole(db, admin, { membershipId: pending!.id, role: "club_coordinator" })).rejects.toThrow(
      /não existe/,
    );
    await setMemberRole(db, admin, { membershipId: pending!.id, role: "teacher" });
    expect((await membershipOf(org.id, a))?.role).toBe("teacher");
    // Último gestor não sai.
    await expect(leaveOrganization(db, admin, org.id)).rejects.toThrow(/outro responsável/);
    await removeMember(db, admin, { membershipId: pending!.id, reason: "Teste" });
    expect((await membershipOf(org.id, a))?.status).toBe("removed");
    // Conta pessoal continua existindo.
    expect((await db.select().from(profiles).where(eq(profiles.id, a)))[0]?.status).toBe("active");
    const logs = await db.select({ action: auditLog.action }).from(auditLog).where(eq(auditLog.organizationId, org.id));
    expect(logs.map((l) => l.action)).toEqual(
      expect.arrayContaining(["organization.create", "membership.approve", "membership.role", "membership.remove"]),
    );
  });

  it("convite por link: só o e-mail convidado aceita, uma vez", async () => {
    const adminId = await user();
    const org = await groupLedBy(adminId, { name: "Grupo Convites" });
    const admin = await actorOf(adminId);
    const invited = await user();
    const { path } = await createInvitation(db, admin, {
      organizationId: org.id,
      email: emailOf(invited),
      role: "teacher",
    });
    const token = path.split("/").pop()!;
    const other = await user();
    await expect(acceptInvitation(db, await actorOf(other), token, emailOf(other))).rejects.toThrow(/outro e-mail/);
    await acceptInvitation(db, await actorOf(invited), token, emailOf(invited));
    expect((await membershipOf(org.id, invited))?.role).toBe("teacher");
    await expect(acceptInvitation(db, await actorOf(invited), token, emailOf(invited))).rejects.toThrow(/válido/);
    await expect(
      createInvitation(db, await actorOf(invited), { organizationId: org.id, email: "x@exemplo.test" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("logo das organizações", () => {
  // Imagens 2x2 válidas (a remoção de metadados exige estrutura correta).
  const png = () =>
    new Uint8Array(
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4XmOUt6plYGBgYgADAAnUANoE5ejmAAAAAElFTkSuQmCC",
        "base64",
      ),
    );
  const jpeg = () =>
    new Uint8Array(
      Buffer.from(
        "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDzmiiivojzj//Z",
        "base64",
      ),
    );

  it("cria grupo com logo, mostra na lista e entrega pela regra de visibilidade", async () => {
    const storage = new MemoryStorage();
    const adminId = await user();
    const org = await groupLedBy(adminId, { name: "Grupo Com Logo", type: "team" }, { storage, bytes: png() });
    const [row] = await db.select().from(organizations).where(eq(organizations.id, org.id));
    expect(row!.logoPath).toMatch(/^org-logos\/[0-9a-f-]{36}\.png$/);
    expect(storage.files.has(row!.logoPath!)).toBe(true);
    const listed = await listPublicOrganizations(db, { q: "Grupo Com Logo" });
    expect(listed[0]?.logoPath).toBe(row!.logoPath);
    // Organização ativa e pública: qualquer pessoa vê o logo.
    expect(await getOrganizationLogo(db, ANONYMOUS, org.slug)).toEqual({ path: row!.logoPath, isPublic: true });
  });

  it("recusa imagem inválida sem criar o grupo nem guardar arquivo", async () => {
    const storage = new MemoryStorage();
    const adminId = await user();
    const svg = new TextEncoder().encode("<svg><script>alert(1)</script></svg>");
    await expect(groupLedBy(adminId, { name: "Grupo Logo Ruim" }, { storage, bytes: svg })).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(storage.files.size).toBe(0);
    const found = await db.select().from(organizations).where(eq(organizations.name, "Grupo Logo Ruim"));
    expect(found).toHaveLength(0);
  });

  it("apaga a imagem enviada quando o cadastro falha", async () => {
    const storage = new MemoryStorage();
    const adminId = await user();
    // Ator com conta inexistente: a gravação no banco falha depois do envio da imagem.
    const ghost = { ...(await actorOf(adminId)), userId: randomUUID() };
    await expect(
      createIndependentGroup(db, ghost, { name: "Grupo Falha No Banco" }, { storage, bytes: png() }),
    ).rejects.toThrow();
    expect(storage.files.size).toBe(0);
  });

  it("só quem edita a página troca ou remove o logo; o arquivo antigo é apagado", async () => {
    const storage = new MemoryStorage();
    const adminId = await user();
    const memberId = await user();
    const org = await groupLedBy(adminId, { name: "Grupo Troca Logo" }, { storage, bytes: png() });
    await requestMembership(db, await actorOf(memberId), org.id);
    const m = await membershipOf(org.id, memberId);
    await reviewMembership(db, await actorOf(adminId), { membershipId: m!.id, approve: true });

    await expect(
      setOrganizationLogo(db, await actorOf(memberId), org.id, { storage, bytes: jpeg() }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setOrganizationLogo(db, ANONYMOUS, org.id, { storage, bytes: jpeg() })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(removeOrganizationLogo(db, storage, await actorOf(memberId), org.id)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(storage.files.size).toBe(1);

    const [before] = await db.select().from(organizations).where(eq(organizations.id, org.id));
    await setOrganizationLogo(db, await actorOf(adminId), org.id, { storage, bytes: jpeg() });
    const [after] = await db.select().from(organizations).where(eq(organizations.id, org.id));
    expect(after!.logoPath).toMatch(/\.jpg$/);
    expect(storage.files.has(before!.logoPath!)).toBe(false);
    expect(storage.files.has(after!.logoPath!)).toBe(true);

    await removeOrganizationLogo(db, storage, await actorOf(adminId), org.id);
    const [removed] = await db.select().from(organizations).where(eq(organizations.id, org.id));
    expect(removed!.logoPath).toBeNull();
    expect(storage.files.size).toBe(0);
    expect(await getOrganizationLogo(db, ANONYMOUS, org.slug)).toBeNull();

    const audits = await db.select({ action: auditLog.action }).from(auditLog).where(eq(auditLog.targetId, org.id));
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining(["organization.logo.set", "organization.logo.remove"]),
    );
  });

  it("logo de escola pendente não aparece para quem está fora", async () => {
    const storage = new MemoryStorage();
    const adminId = await user();
    const school = await schoolLedBy(adminId, { name: "Escola Logo Pendente" });
    await setOrganizationLogo(db, await actorOf(adminId), school.id, { storage, bytes: png() });
    expect(await getOrganizationLogo(db, ANONYMOUS, school.slug)).toBeNull();
    expect(await getOrganizationLogo(db, await actorOf(await user()), school.slug)).toBeNull();
    expect(await getOrganizationLogo(db, await actorOf(adminId), school.slug)).toMatchObject({ isPublic: false });
  });
});

describe("Superclube", () => {
  it("só o superadministrador escolhe; só um grupo independente ativo; só pode haver um", async () => {
    const superId = await user("super_admin");
    const adminCentauri = await user("centauri_admin");
    const ownerId = await user();
    const org = await groupLedBy(ownerId, { name: "Grupo Superclube Teste" });
    const other = await groupLedBy(ownerId, { name: "Grupo Segundo Candidato" });

    for (const actor of [ANONYMOUS, await actorOf(ownerId), await actorOf(adminCentauri)]) {
      await expect(setSuperclub(db, actor, { organizationId: org.id, superclub: true })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
    }

    const school = await schoolLedBy(ownerId, { name: "Escola Não Superclube" });
    await expect(
      setSuperclub(db, await actorOf(superId), { organizationId: school.id, superclub: true }),
    ).rejects.toThrow(/grupo independente ativo/);

    // Pode haver um Superclube de outro teste/ambiente: desfaz antes.
    const existing = await db.select().from(organizations).where(eq(organizations.type, "superclub"));
    for (const e of existing)
      await setSuperclub(db, await actorOf(superId), { organizationId: e.id, superclub: false });

    await setSuperclub(db, await actorOf(superId), { organizationId: org.id, superclub: true });
    const [row] = await db.select().from(organizations).where(eq(organizations.id, org.id));
    expect(row!.type).toBe("superclub");
    // Papéis continuam valendo: o administrador do grupo ainda edita a página.
    const page = await getOrganizationPage(db, await actorOf(ownerId), org.slug);
    expect(page!.can.edit).toBe(true);
    // Aparece primeiro na lista pública.
    const listed = await listPublicOrganizations(db);
    expect(listed[0]?.id).toBe(org.id);

    await expect(
      setSuperclub(db, await actorOf(superId), { organizationId: other.id, superclub: true }),
    ).rejects.toThrow(/já é o Superclube/);

    await setSuperclub(db, await actorOf(superId), { organizationId: org.id, superclub: false });
    const [back] = await db.select().from(organizations).where(eq(organizations.id, org.id));
    expect(back!.type).toBe("independent_group");
    const audits = await db.select({ action: auditLog.action }).from(auditLog).where(eq(auditLog.targetId, org.id));
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining(["organization.superclub.set", "organization.superclub.unset"]),
    );
  });

  it("o banco impede dois Superclubes e Superclube com organização-mãe", async () => {
    const ownerId = await user();
    const a = await groupLedBy(ownerId, { name: "Grupo Banco Um" });
    const b = await groupLedBy(ownerId, { name: "Grupo Banco Dois" });
    await db.update(organizations).set({ type: "independent_group" }).where(eq(organizations.type, "superclub"));
    await db.update(organizations).set({ type: "superclub" }).where(eq(organizations.id, a.id));
    await expect(
      db.update(organizations).set({ type: "superclub" }).where(eq(organizations.id, b.id)),
    ).rejects.toThrow();
    await expect(db.update(organizations).set({ parentId: b.id }).where(eq(organizations.id, a.id))).rejects.toThrow();
    await db.update(organizations).set({ type: "independent_group" }).where(eq(organizations.id, a.id));
  });
});

describe("fóruns", () => {
  it("visitante lê fórum público, cadastrado publica, edita e apaga a própria mensagem", async () => {
    const forum = await publicForum();
    const authorId = await user();
    const author = await actorOf(authorId);
    await expect(
      createTopic(db, ANONYMOUS, { forumId: forum.id, title: "Olá a todos", body: "x" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    const topic = await createTopic(db, author, { forumId: forum.id, title: "Como observar Saturno?", body: "Dicas?" });
    const replier = await user();
    const reply = await replyToTopic(db, await actorOf(replier), { topicId: topic.id, body: "Use um telescópio." });
    const { topics: list } = await listTopics(db, ANONYMOUS, forum.id);
    expect(list.find((t) => t.id === topic.id)?.replies).toBe(1);
    // Autor do tópico é notificado da resposta.
    expect(await unreadCount(db, author)).toBeGreaterThan(0);
    await markAllRead(db, author);
    expect(await unreadCount(db, author)).toBe(0);
    // Só o autor edita.
    await expect(editPost(db, author, { postId: reply.id, body: "invadido" })).rejects.toThrow(/Só quem escreveu/);
    await editPost(db, await actorOf(replier), { postId: reply.id, body: "Use binóculos também." });
    await deleteOwnPost(db, await actorOf(replier), reply.id);
    const view = await getTopic(db, ANONYMOUS, topic.id);
    expect(view?.posts[1]?.state).toBe("deleted");
    expect(view?.posts[1]?.body).toBeNull();
  });

  it("limite de 5 tópicos por hora", async () => {
    const forum = await publicForum();
    const a = await actorOf(await user());
    for (let i = 0; i < 5; i++) await createTopic(db, a, { forumId: forum.id, title: `Tópico ${i}`, body: "x" });
    await expect(createTopic(db, a, { forumId: forum.id, title: "Sexto", body: "x" })).rejects.toThrow(/5 tópicos/);
  });

  it("fórum privado: só participantes leem; acesso selecionado restringe", async () => {
    const adminId = await user("centauri_admin");
    const ownerId = await user();
    const org = await groupLedBy(ownerId, { name: "Grupo Fórum Privado" });
    // Sem filiação, o administrador do grupo ainda não cria fórum privado (D-013).
    await expect(
      createPrivateForum(db, await actorOf(ownerId), { organizationId: org.id, name: "Interno" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    const forum = await createPrivateForum(db, await actorOf(adminId), { organizationId: org.id, name: "Interno" });
    const outsider = await actorOf(await user());
    await expect(listTopics(db, outsider, forum.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listTopics(db, ANONYMOUS, forum.id)).rejects.toBeInstanceOf(ForbiddenError);
    const topic = await createTopic(db, await actorOf(ownerId), {
      forumId: forum.id,
      title: "Reunião",
      body: "Sexta.",
    });
    expect(await getTopic(db, outsider, topic.id)).toBeNull();
    const selected = await createPrivateForum(db, await actorOf(adminId), {
      organizationId: org.id,
      name: "Coordenação",
      access: "selected",
    });
    const memberId = await user();
    await requestMembership(db, await actorOf(memberId), org.id);
    await reviewMembership(db, await actorOf(ownerId), {
      membershipId: (await membershipOf(org.id, memberId))!.id,
      approve: true,
    });
    await listTopics(db, await actorOf(memberId), forum.id);
    await expect(listTopics(db, await actorOf(memberId), selected.id)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("moderação", () => {
  async function setup() {
    const forum = await publicForum();
    const authorId = await user();
    const topic = await createTopic(db, await actorOf(authorId), {
      forumId: forum.id,
      title: "Tópico denunciado",
      body: "Corpo",
    });
    const [first] = await db.select().from(posts).where(eq(posts.topicId, topic.id));
    return { forum, authorId, topic, postId: first!.id };
  }

  it("denúncia urgente oculta na hora e notifica a equipe", async () => {
    const { postId, topic } = await setup();
    const modId = await user("moderator");
    const reporter = await actorOf(await user());
    const r = await createReport(db, reporter, { targetType: "post", targetId: postId, reason: "personal_data" });
    expect(r).toMatchObject({ hidden: true, priority: "urgent" });
    await expect(
      createReport(db, reporter, { targetType: "post", targetId: postId, reason: "personal_data" }),
    ).rejects.toThrow(/já denunciou/);
    const view = await getTopic(db, ANONYMOUS, topic.id);
    expect(view?.posts[0]?.state).toBe("hidden");
    expect(view?.posts[0]?.body).toBeNull();
    const modNotes = await db.select().from(notifications).where(eq(notifications.userId, modId));
    expect(modNotes.some((n) => n.kind === "moderation.report")).toBe(true);
  });

  it("três denúncias distintas ocultam; moderação decide e avisa as partes", async () => {
    const { postId, authorId } = await setup();
    const reporterIds = [await user(), await user(), await user()];
    for (const [i, id] of reporterIds.entries()) {
      const res = await createReport(db, await actorOf(id), { targetType: "post", targetId: postId, reason: "spam" });
      expect(res.hidden).toBe(i === 2);
    }
    const [r] = await db.select().from(reports).where(eq(reports.targetId, postId)).limit(1);
    expect(r?.priority).toBe("normal");
    const mod = await actorOf(await user("moderator"));
    const queue = await listQueue(db, mod);
    const item = queue.find((q) => q.targetId === postId);
    expect(item?.reportCount).toBe(3);
    // Usuário comum não vê a fila.
    await expect(listQueue(db, await actorOf(await user()))).rejects.toBeInstanceOf(ForbiddenError);
    // Denunciante que é moderador não decide (conflito).
    const conflictedId = await user("moderator");
    await createReport(db, await actorOf(conflictedId), { targetType: "post", targetId: postId, reason: "spam" });
    await expect(
      resolveReports(db, await actorOf(conflictedId), {
        targetType: "post",
        targetId: postId,
        decision: "hide",
        note: "spam",
      }),
    ).rejects.toThrow(/parte/);
    await resolveReports(db, mod, {
      targetType: "post",
      targetId: postId,
      decision: "hide",
      note: "Propaganda comercial.",
    });
    const statuses = await db.select({ s: reports.status }).from(reports).where(eq(reports.targetId, postId));
    expect(statuses.every((s) => s.s === "resolved")).toBe(true);
    const authorNotes = await db.select().from(notifications).where(eq(notifications.userId, authorId));
    expect(authorNotes.some((n) => n.kind === "moderation.hidden" && n.body?.includes("recorrer"))).toBe(true);
    const actions = await db.select().from(moderationActions).where(eq(moderationActions.targetId, postId));
    expect(actions.map((a) => a.kind)).toEqual(expect.arrayContaining(["auto_hide", "hide"]));
  });

  it("manter reexibe conteúdo oculto automaticamente", async () => {
    const { postId } = await setup();
    await createReport(db, await actorOf(await user()), { targetType: "post", targetId: postId, reason: "threat" });
    const mod = await actorOf(await user("moderator"));
    await resolveReports(db, mod, { targetType: "post", targetId: postId, decision: "keep", note: "Sem ameaça real." });
    const [p] = await db.select().from(posts).where(eq(posts.id, postId));
    expect(p?.hiddenAt).toBeNull();
  });

  it("advertência pela moderação; suspensão só pela administração e bloqueia publicar", async () => {
    const { forum, authorId } = await setup();
    const mod = await actorOf(await user("moderator"));
    await warnUser(db, mod, { userId: authorId, reason: "Linguagem ofensiva." });
    await expect(suspendUser(db, mod, { userId: authorId, reason: "x" + "yz" })).rejects.toBeInstanceOf(ForbiddenError);
    const admin = await actorOf(await user("centauri_admin"));
    await suspendUser(db, admin, { userId: authorId, reason: "Reincidência." });
    const suspended = await actorOf(authorId);
    await expect(
      createTopic(db, suspended, { forumId: forum.id, title: "Tentativa", body: "x" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    // Continua lendo.
    await listTopics(db, suspended, forum.id);
    const [prof] = await db.select().from(profiles).where(eq(profiles.id, authorId));
    expect(prof?.postingSuspendedUntil?.getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
  });

  it("administrador do grupo modera fila do fórum privado da própria organização", async () => {
    const ownerId = await user();
    const org = await groupLedBy(ownerId, { name: "Grupo Moderação Local" });
    const forum = await createPrivateForum(db, await actorOf(await user("centauri_admin")), {
      organizationId: org.id,
      name: "Privado",
    });
    const memberId = await user();
    await requestMembership(db, await actorOf(memberId), org.id);
    await reviewMembership(db, await actorOf(ownerId), {
      membershipId: (await membershipOf(org.id, memberId))!.id,
      approve: true,
    });
    const topic = await createTopic(db, await actorOf(memberId), {
      forumId: forum.id,
      title: "Assunto",
      body: "Texto",
    });
    const [post] = await db.select().from(topics).where(eq(topics.id, topic.id));
    const reporterId = await user();
    // Quem não vê o fórum não denuncia.
    await expect(
      createReport(db, await actorOf(reporterId), { targetType: "topic", targetId: post!.id, reason: "spam" }),
    ).rejects.toThrow(/não encontrado/);
    const owner = await actorOf(ownerId);
    const secondId = await user();
    await requestMembership(db, await actorOf(secondId), org.id);
    await reviewMembership(db, owner, { membershipId: (await membershipOf(org.id, secondId))!.id, approve: true });
    await createReport(db, await actorOf(secondId), { targetType: "topic", targetId: topic.id, reason: "harassment" });
    const queue = await listQueue(db, await actorOf(ownerId));
    expect(queue.map((q) => q.targetId)).toContain(topic.id);
    await resolveReports(db, await actorOf(ownerId), {
      targetType: "topic",
      targetId: topic.id,
      decision: "hide",
      note: "Ofensa a colega.",
    });
    const [t] = await db.select().from(topics).where(eq(topics.id, topic.id));
    expect(t?.hiddenAt).not.toBeNull();
  });
});
