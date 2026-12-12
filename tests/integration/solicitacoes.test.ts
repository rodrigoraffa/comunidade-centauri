import { and, count, desc, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { MemoryStorage } from "@/adapters/storage/memory";
import {
  affiliations,
  auditLog,
  memberships,
  notifications,
  organizationRequestHistory,
  organizationRequests,
  organizations,
  platformRoles,
} from "@/lib/db/schema";
import { DomainError, ValidationError } from "@/lib/errors";
import { loadActor } from "@/modules/accounts";
import {
  approveRequest,
  claimFormLink,
  CONTACT_LIMIT_PER_HOUR,
  confirmRequestFile,
  createFormLink,
  getFormAccess,
  getRequestForAdmin,
  listRequests,
  MAX_REQUEST_FILES,
  myRequests,
  prepareRequestFile,
  rejectRequest,
  requestChanges,
  requestFileLink,
  saveAdminNotes,
  setRequestLogo,
  startReview,
  submitContact,
  submitForm,
} from "@/modules/organization-requests";
import { ANONYMOUS, ForbiddenError } from "@/modules/permissions";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

async function user(role?: "moderator" | "centauri_admin" | "super_admin") {
  const id = await createAuthUser(db);
  if (role) await db.insert(platformRoles).values({ userId: id, role });
  return id;
}
const actorOf = (id: string) => loadActor(db, id);
const randomIp = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Date.now() % 250}`;

function form(overrides: Record<string, unknown> = {}) {
  return {
    orgName: `Equipe Foguete ${Date.now()}`,
    kind: "rocket_team" as const,
    linkedInstitution: "Escola Estadual Exemplo",
    city: "Campinas",
    state: "SP" as const,
    website: "https://exemplo.org",
    socialLinks: "@equipefoguete",
    leaderFullName: "Maria da Silva Souza",
    leaderEmail: "maria@exemplo.test",
    leaderPhone: "(19) 99999-0000",
    leaderRole: "Professora de física",
    leaderRelationship: "Orientadora",
    scienceAreas: ["Astronáutica e foguetes", "Física"] as never,
    description: "Construímos foguetes de garrafa PET e participamos da mostra brasileira de foguetes.",
    foundedOn: "2022-03-01",
    approxMembers: "25",
    projects: "Foguetes PET",
    competitions: "MOBFOG",
    confirm: true as const,
    ...overrides,
  };
}

/** Link do Clube aberto pelo responsável (liga a solicitação à conta). */
async function claimed(orgName = "Rascunho") {
  const admin = await actorOf(await user("centauri_admin"));
  const leaderId = await user();
  const link = await createFormLink(db, admin, { orgName });
  const leader = await actorOf(leaderId);
  expect(await claimFormLink(db, leader, link.token)).toEqual({ state: "ok", requestId: link.requestId });
  return { admin, leaderId, leader, ...link };
}

/** Link gerado + formulário enviado pelo responsável. */
async function submitted(overrides: Record<string, unknown> = {}) {
  const c = await claimed();
  await submitForm(db, c.leader, c.requestId, form(overrides));
  return c;
}

const png = () =>
  new Uint8Array(
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4XmOUt6plYGBgYgADAAnUANoE5ejmAAAAAElFTkSuQmCC",
      "base64",
    ),
  );

describe("pedido de contato (página pública)", () => {
  it("visitante pede contato; não cria organização; administração é avisada", async () => {
    const before = await db.select({ n: count() }).from(organizations);
    const name = `Clube Contato ${Date.now()}`;
    const adminId = await user("centauri_admin");
    expect(
      await submitContact(
        db,
        ANONYMOUS,
        { contactName: "Ana", contactEmail: "ana@exemplo.test", orgName: name, city: "Santos", state: "SP" },
        { ip: randomIp() },
      ),
    ).toBe(true);
    const [r] = await db.select().from(organizationRequests).where(eq(organizationRequests.orgName, name));
    expect(r?.status).toBe("awaiting_form");
    expect(r?.contactIpHash).toMatch(/^[0-9a-f]{64}$/);
    expect((await db.select({ n: count() }).from(organizations))[0]?.n).toBe(before[0]?.n);
    const notes = await db.select().from(notifications).where(eq(notifications.userId, adminId));
    expect(notes.some((n) => n.title.includes(name))).toBe(true);
  });

  it("campo-armadilha descarta o envio; limite por IP", async () => {
    const ip = randomIp();
    const base = { contactName: "Robô", contactEmail: "r@exemplo.test", orgName: "Spam Ltda" };
    expect(await submitContact(db, ANONYMOUS, { ...base, trap: "x" }, { ip })).toBe(false);
    for (let i = 0; i < CONTACT_LIMIT_PER_HOUR; i++) {
      await submitContact(db, ANONYMOUS, { ...base, orgName: `Clube Limite ${i}` }, { ip });
    }
    await expect(submitContact(db, ANONYMOUS, base, { ip })).rejects.toThrow(/Muitos pedidos/);
    await expect(
      submitContact(db, ANONYMOUS, { ...base, contactEmail: "não-é-email" }, { ip: randomIp() }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("link e formulário", () => {
  it("só a administração gera link; moderador e cadastrado não", async () => {
    for (const a of [ANONYMOUS, await actorOf(await user()), await actorOf(await user("moderator"))]) {
      await expect(createFormLink(db, a, { orgName: "Clube X" })).rejects.toBeInstanceOf(ForbiddenError);
    }
    const link = await createFormLink(db, await actorOf(await user("centauri_admin")), { orgName: "Clube X" });
    expect(link.path).toBe(`/cadastrar-organizacao/formulario/${link.token}`);
    const [r] = await db.select().from(organizationRequests).where(eq(organizationRequests.id, link.requestId));
    expect(r?.formTokenHash).not.toContain(link.token);
  });

  it("link exige conta, é válido e não vencido; o formulário é só do responsável", async () => {
    const admin = await actorOf(await user("centauri_admin"));
    const link = await createFormLink(db, admin, { orgName: "Clube Prazo" });
    await expect(claimFormLink(db, ANONYMOUS, link.token)).rejects.toBeInstanceOf(ForbiddenError);
    const leader = await actorOf(await user());
    expect((await claimFormLink(db, leader, "token-que-nao-existe-123456")).state).toBe("invalid");
    const later = new Date(Date.now() + 31 * 86_400_000);
    expect((await claimFormLink(db, leader, link.token, later)).state).toBe("invalid");
    // Antes de abrir o link, ninguém vê a solicitação pelo endereço dela.
    expect((await getFormAccess(db, leader, link.requestId)).state).toBe("invalid");
    expect((await claimFormLink(db, leader, link.token)).state).toBe("ok");
    expect((await getFormAccess(db, leader, link.requestId)).state).toBe("open");
    const other = await actorOf(await user());
    expect((await claimFormLink(db, other, link.token)).state).toBe("taken");
    expect((await getFormAccess(db, other, link.requestId)).state).toBe("invalid");
    await expect(submitForm(db, other, link.requestId, form())).rejects.toThrow(/não encontrada/);
  });

  it("envio valida campos, vira Recebida e fecha o formulário", async () => {
    const { leader, leaderId, requestId } = await claimed("Clube Campos");
    await expect(
      submitForm(db, leader, requestId, form({ state: "XX", scienceAreas: [], confirm: false })),
    ).rejects.toBeInstanceOf(ValidationError);
    await submitForm(db, leader, requestId, form());
    const [r] = await db.select().from(organizationRequests).where(eq(organizationRequests.id, requestId));
    expect(r?.status).toBe("received");
    expect(r?.leaderUserId).toBe(leaderId);
    expect(r?.approxMembers).toBe(25);
    expect((await getFormAccess(db, leader, requestId)).state).toBe("closed");
    await expect(submitForm(db, leader, requestId, form())).rejects.toThrow(/já foi enviado/);
    expect((await myRequests(db, leader)).map((m) => m.id)).toContain(requestId);
  });
});

describe("arquivos opcionais", () => {
  it("até 5 arquivos privados; conteúdo conferido; só a administração baixa", async () => {
    const { admin, leader, requestId } = await claimed("Clube Arquivos");
    const storage = new MemoryStorage();
    await expect(
      prepareRequestFile(db, storage, leader, requestId, { fileName: "video.mp4", size: 10 }),
    ).rejects.toThrow(/PDF ou imagem/);
    await expect(
      prepareRequestFile(db, storage, leader, requestId, { fileName: "a.pdf", size: 11 * 1024 * 1024 }),
    ).rejects.toThrow(/10 MB/);
    const fake = await prepareRequestFile(db, storage, leader, requestId, { fileName: "falso.pdf", size: 5 });
    storage.put(fake.path, new TextEncoder().encode("olá!!"));
    await expect(
      confirmRequestFile(db, storage, leader, requestId, { path: fake.path, originalName: "falso.pdf" }),
    ).rejects.toThrow();
    expect(storage.files.has(fake.path)).toBe(false);
    for (let i = 0; i < MAX_REQUEST_FILES; i++) {
      const p = await prepareRequestFile(db, storage, leader, requestId, { fileName: `doc${i}.pdf`, size: 14 });
      storage.put(p.path, new TextEncoder().encode("%PDF-1.4 teste"));
      await confirmRequestFile(db, storage, leader, requestId, { path: p.path, originalName: `doc${i}.pdf` });
    }
    await expect(
      prepareRequestFile(db, storage, leader, requestId, { fileName: "extra.pdf", size: 14 }),
    ).rejects.toThrow(/no máximo 5/);
    const page = await getRequestForAdmin(db, admin, requestId);
    expect(page?.files).toHaveLength(MAX_REQUEST_FILES);
    const fileId = page!.files[0]!.id;
    expect(await requestFileLink(db, storage, admin, fileId)).toMatch(/^memory:\/\/download\//);
    await expect(requestFileLink(db, storage, leader, fileId)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("painel da administração", () => {
  it("lista, busca e filtra; ficha só para a administração (protege dados do responsável)", async () => {
    const { admin, requestId } = await submitted({ orgName: "Clube Busca Andrômeda", kind: "astronomy_club" });
    const found = await listRequests(db, admin, { q: "andrômeda", kind: "astronomy_club", state: "SP" });
    expect(found.map((r) => r.id)).toContain(requestId);
    expect((await listRequests(db, admin, { q: "andrômeda", state: "RJ" })).map((r) => r.id)).not.toContain(requestId);
    expect((await listRequests(db, admin, { q: "andrômeda", status: "approved" })).length).toBe(0);
    const page = await getRequestForAdmin(db, admin, requestId);
    expect(page?.request.leaderPhone).toBe("(19) 99999-0000");
    for (const a of [ANONYMOUS, await actorOf(await user()), await actorOf(await user("moderator"))]) {
      await expect(listRequests(db, a)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(getRequestForAdmin(db, a, requestId)).rejects.toBeInstanceOf(ForbiddenError);
    }
  });

  it("pedir ajustes reabre o formulário para o mesmo responsável", async () => {
    const { admin, leaderId, requestId } = await submitted();
    await startReview(db, admin, { requestId });
    await requestChanges(db, admin, { requestId, message: "Informe o site oficial da equipe." });
    const leader = await actorOf(leaderId);
    const access = await getFormAccess(db, leader, requestId);
    expect(access.state).toBe("open");
    if (access.state === "open") expect(access.request.changesMessage).toMatch(/site oficial/);
    await submitForm(db, leader, requestId, form({ website: "https://equipe.example" }));
    const [r] = await db.select().from(organizationRequests).where(eq(organizationRequests.id, requestId));
    expect(r?.status).toBe("received");
    const notes = await db.select().from(notifications).where(eq(notifications.userId, leaderId));
    expect(notes.some((n) => n.kind === "organization_request.changes")).toBe(true);
  });

  it("aprovação cria a organização e liga o responsável como administrador, sem assinatura", async () => {
    const { admin, leader, leaderId, requestId } = await claimed("Equipe Aprovada Órbita");
    const storage = new MemoryStorage();
    await setRequestLogo(db, leader, requestId, { storage, bytes: png() });
    await expect(
      setRequestLogo(db, leader, requestId, { storage, bytes: new TextEncoder().encode("não é imagem") }),
    ).rejects.toBeInstanceOf(ValidationError);
    await submitForm(db, leader, requestId, form({ orgName: "Equipe Aprovada Órbita" }));
    await expect(setRequestLogo(db, leader, requestId, { storage, bytes: png() })).rejects.toThrow(/já foi enviado/);
    await saveAdminNotes(db, admin, { requestId, notes: "Conferido pelo Instagram da equipe." });
    const org = await approveRequest(db, admin, { requestId, note: "Bem-vindos!" });
    const [created] = await db.select().from(organizations).where(eq(organizations.id, org.id));
    expect(created).toMatchObject({
      type: "team",
      status: "active",
      name: "Equipe Aprovada Órbita",
      website: "https://exemplo.org",
      socialLinks: "@equipefoguete",
      foundedOn: "2022-03-01",
      city: "Campinas",
      state: "SP",
    });
    // O logo enviado na solicitação vira o logo da página pública.
    expect(created?.logoPath).toMatch(/^org-logos\/[0-9a-f-]{36}\.png$/);
    expect(storage.files.has(created!.logoPath!)).toBe(true);
    const [m] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.organizationId, org.id), eq(memberships.userId, leaderId)));
    expect(m).toMatchObject({ role: "group_admin", status: "active" });
    // Vínculo com organização não dá assinatura nem filiação.
    expect(await db.select().from(affiliations).where(eq(affiliations.holderOrganizationId, org.id))).toHaveLength(0);
    expect((await actorOf(leaderId)).entitlements.supporter).toBe(false);
    const [r] = await db.select().from(organizationRequests).where(eq(organizationRequests.id, requestId));
    expect(r).toMatchObject({ status: "approved", organizationId: org.id });
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "organization_request.approve"))
      .orderBy(desc(auditLog.id))
      .limit(1);
    expect(audit?.targetId).toBe(requestId);
    // Não aprova duas vezes; não recusa depois de aprovada.
    await expect(approveRequest(db, admin, { requestId })).rejects.toBeInstanceOf(DomainError);
    await expect(rejectRequest(db, admin, { requestId })).rejects.toBeInstanceOf(DomainError);
  });

  it("escola aprovada: responsável vira administrador institucional", async () => {
    const { admin, leaderId, requestId } = await submitted({ orgName: "Escola Aprovada Vega", kind: "school" });
    const org = await approveRequest(db, admin, { requestId });
    const [m] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.organizationId, org.id), eq(memberships.userId, leaderId)));
    expect(m?.role).toBe("institutional_admin");
  });

  it("recusa guarda o histórico; só a administração decide", async () => {
    const admin = await actorOf(await user("centauri_admin"));
    const link = await createFormLink(db, admin, { orgName: "Clube Recusado" });
    await expect(rejectRequest(db, await actorOf(await user("moderator")), link)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await rejectRequest(db, admin, { requestId: link.requestId, note: "Fora do escopo." });
    const history = await db
      .select()
      .from(organizationRequestHistory)
      .where(eq(organizationRequestHistory.requestId, link.requestId));
    expect(history.map((h) => h.event)).toEqual(["link_created", "rejected"]);
    // Histórico é somente inserção.
    await expect(
      db.execute(sql`update organization_request_history set note = 'x' where request_id = ${link.requestId}`),
    ).rejects.toThrow();
    // Formulário de solicitação recusada não abre mais.
    expect((await claimFormLink(db, await actorOf(await user()), link.token)).state).toBe("invalid");
  });

  it("cadastrado comum não cria organização direto nem aprova a própria solicitação", async () => {
    const { leaderId, requestId } = await submitted();
    const leader = await actorOf(leaderId);
    await expect(approveRequest(db, leader, { requestId })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(startReview(db, leader, { requestId })).rejects.toBeInstanceOf(ForbiddenError);
  });
});
