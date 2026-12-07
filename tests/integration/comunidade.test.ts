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
  getOrganizationPage,
  leaveOrganization,
  listMembers,
  removeMember,
  requestMembership,
  requestSchool,
  reviewMembership,
  reviewSchool,
  setMemberRole,
} from "@/modules/organizations";
import { ANONYMOUS, ForbiddenError } from "@/modules/permissions";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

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
  it("qualquer cadastrado cria grupo independente e vira administrador; visitante não", async () => {
    const id = await user();
    const org = await createIndependentGroup(db, await actorOf(id), { name: "Grupo Órion de Testes" });
    expect(org.slug).toMatch(/^grupo-orion-de-testes/);
    expect((await membershipOf(org.id, id))?.role).toBe("group_admin");
    await expect(createIndependentGroup(db, ANONYMOUS, { name: "Sem conta" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("escola fica pendente até a administração aprovar; INEP não se repete", async () => {
    const requester = await user();
    const inep = String(Math.floor(10_000_000 + Math.random() * 89_999_999));
    const school = await requestSchool(db, await actorOf(requester), { name: "Escola Estadual Teste", inepCode: inep });
    const [row] = await db.select().from(organizations).where(eq(organizations.id, school.id));
    expect(row?.status).toBe("pending");
    // Pendente: não aparece para visitantes.
    expect(await getOrganizationPage(db, ANONYMOUS, school.slug)).toBeNull();
    await expect(requestSchool(db, await actorOf(await user()), { name: "Outra", inepCode: inep })).rejects.toThrow(
      /INEP/,
    );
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
    const org = await createIndependentGroup(db, await actorOf(adminId), { name: "Grupo Página Pública" });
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
    const org = await createIndependentGroup(db, await actorOf(adminId), { name: "Grupo Participantes" });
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
    const org = await createIndependentGroup(db, await actorOf(adminId), { name: "Grupo Convites" });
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
    const org = await createIndependentGroup(db, await actorOf(ownerId), { name: "Grupo Fórum Privado" });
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
    const org = await createIndependentGroup(db, await actorOf(ownerId), { name: "Grupo Moderação Local" });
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
