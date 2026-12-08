import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { MemoryStorage } from "@/adapters/storage/memory";
import { auditLog, notifications, platformRoles, profiles, tickets } from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import { ForbiddenError } from "@/modules/permissions";
import {
  attachmentLink,
  confirmAttachment,
  createTicket,
  getTicket,
  listMyTickets,
  listTicketsForAdmin,
  prepareAttachment,
  replyToTicket,
  ticketCode,
  updateTicket,
} from "@/modules/support";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);
const storage = new MemoryStorage();

async function admin() {
  const id = await createAuthUser(db);
  await db.insert(platformRoles).values({ userId: id, role: "centauri_admin" });
  return loadActor(db, id);
}
const input = {
  category: "affiliation" as const,
  subject: "Dúvida sobre o boleto",
  body: "Não recebi o boleto da filiação.",
};

describe("central de suporte", () => {
  it("abre chamado com identificador, equipe é avisada; só dono e equipe veem", async () => {
    const team = await admin();
    const owner = await loadActor(db, await createAuthUser(db));
    const t = await createTicket(db, owner, input);
    expect(ticketCode(t.number)).toMatch(/^CC-\d{5}$/);
    expect((await listMyTickets(db, owner)).map((x) => x.id)).toContain(t.id);
    const other = await loadActor(db, await createAuthUser(db));
    await expect(getTicket(db, other, t.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listTicketsForAdmin(db, owner)).rejects.toBeInstanceOf(ForbiddenError);
    expect((await listTicketsForAdmin(db, team, { status: "active" })).some((r) => r.ticket.id === t.id)).toBe(true);
    const notes = await db.select().from(notifications).where(eq(notifications.userId, team.userId!));
    expect(notes.some((n) => n.kind === "ticket.new")).toBe(true);
  });

  it("nota interna não aparece para quem abriu; respostas mudam a situação", async () => {
    const team = await admin();
    const owner = await loadActor(db, await createAuthUser(db));
    const t = await createTicket(db, owner, input);
    await expect(replyToTicket(db, owner, { ticketId: t.id, body: "oi", internal: true })).rejects.toThrow(/equipe/);
    await replyToTicket(db, team, { ticketId: t.id, body: "Conferindo com o financeiro.", internal: true });
    await replyToTicket(db, team, { ticketId: t.id, body: "Pode confirmar seu e-mail?" });
    let [row] = await db.select().from(tickets).where(eq(tickets.id, t.id));
    expect(row).toMatchObject({ status: "waiting_user", assignedTo: team.userId });
    const ownerView = await getTicket(db, owner, t.id);
    expect(ownerView.messages.some((m) => m.message.internal)).toBe(false);
    expect((await getTicket(db, team, t.id)).messages.some((m) => m.message.internal)).toBe(true);
    await replyToTicket(db, owner, { ticketId: t.id, body: "Confirmo, é este mesmo." });
    [row] = await db.select().from(tickets).where(eq(tickets.id, t.id));
    expect(row!.status).toBe("in_progress");
  });

  it("resolver exige registro; encerrado não recebe mais mensagens; tudo auditado", async () => {
    const team = await admin();
    const owner = await loadActor(db, await createAuthUser(db));
    const t = await createTicket(db, owner, input);
    await expect(updateTicket(db, owner, { ticketId: t.id, status: "closed" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateTicket(db, team, { ticketId: t.id, status: "resolved" })).rejects.toThrow(/Registre/);
    const plain = await createAuthUser(db);
    await expect(updateTicket(db, team, { ticketId: t.id, status: "in_progress", assignedTo: plain })).rejects.toThrow(
      /administração/,
    );
    await updateTicket(db, team, { ticketId: t.id, status: "closed", resolution: "Boleto reenviado." });
    await expect(replyToTicket(db, owner, { ticketId: t.id, body: "Mais uma coisa" })).rejects.toThrow(/encerrado/);
    const logs = await db.select().from(auditLog).where(eq(auditLog.targetId, t.id));
    expect(logs.map((l) => l.action)).toContain("ticket.update");
  });

  it("conta bloqueada ainda abre chamado (recurso)", async () => {
    const id = await createAuthUser(db);
    await db.update(profiles).set({ status: "blocked" }).where(eq(profiles.id, id));
    const blocked = await loadActor(db, id);
    const t = await createTicket(db, blocked, { ...input, category: "other", subject: "Recurso do bloqueio" });
    expect((await getTicket(db, blocked, t.id)).ticket.id).toBe(t.id);
  });

  it("anexo: confere o conteúdo, recusa falso, link só para quem vê o chamado", async () => {
    const owner = await loadActor(db, await createAuthUser(db));
    const t = await createTicket(db, owner, input);
    await expect(
      prepareAttachment(db, storage, owner, { ticketId: t.id, fileName: "x.exe", size: 10 }),
    ).rejects.toThrow(/PDF ou imagem/);
    const fake = await prepareAttachment(db, storage, owner, { ticketId: t.id, fileName: "falso.pdf", size: 5 });
    storage.put(fake.path, new TextEncoder().encode("texto"));
    await expect(
      confirmAttachment(db, storage, owner, { ticketId: t.id, path: fake.path, originalName: "falso.pdf" }),
    ).rejects.toThrow(/conteúdo/);
    expect(storage.files.has(fake.path)).toBe(false);

    const ok = await prepareAttachment(db, storage, owner, { ticketId: t.id, fileName: "comprovante.pdf", size: 10 });
    storage.put(ok.path, new TextEncoder().encode("%PDF-1.4 teste"));
    await confirmAttachment(db, storage, owner, { ticketId: t.id, path: ok.path, originalName: "comprovante.pdf" });
    const page = await getTicket(db, owner, t.id);
    expect(page.attachments).toHaveLength(1);
    expect(await attachmentLink(db, storage, owner, page.attachments[0]!.id)).toContain("expires=60");
    const other = await loadActor(db, await createAuthUser(db));
    await expect(attachmentLink(db, storage, other, page.attachments[0]!.id)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
