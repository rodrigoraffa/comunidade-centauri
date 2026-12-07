/**
 * Integração com o banco (PostgreSQL do Supabase local, com as migrações aplicadas).
 * Rodar com `npx supabase db start` (ou `supabase start`) antes de `npm run test:integration`.
 */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditLog, consents, platformRoles, profiles } from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import { listAudit, recordAudit } from "@/modules/audit";
import { decide } from "@/modules/permissions";
import { createAuthUser, createOrganization, createTestDb, deleteAuthUser } from "../helpers/db";
import { eq } from "drizzle-orm";

const { db, close } = createTestDb();
afterAll(close);

describe("cadastro (gatilho handle_new_user)", () => {
  it("cria perfil e registra consentimentos com a versão dos termos", async () => {
    const id = await createAuthUser(db, { displayName: "Ana Teste", termsVersion: "v-teste" });
    const [profile] = await db.select().from(profiles).where(eq(profiles.id, id));
    expect(profile?.displayName).toBe("Ana Teste");
    expect(profile?.status).toBe("active");
    const rows = await db.select().from(consents).where(eq(consents.userId, id));
    expect(rows.map((r) => r.kind).sort()).toEqual(["age_18_plus_declaration", "privacy_policy", "terms_of_use"]);
    expect(rows.every((r) => r.documentVersion === "v-teste" && r.granted)).toBe(true);
  });

  it("recusa cadastro sem declaração de maioridade", async () => {
    await expect(createAuthUser(db, { ageDeclaration: false })).rejects.toThrow();
  });

  it("recusa cadastro sem aceite dos termos", async () => {
    await expect(createAuthUser(db, { termsVersion: null })).rejects.toThrow();
  });

  it("recusa cadastro sem nome", async () => {
    await expect(createAuthUser(db, { displayName: " " })).rejects.toThrow();
  });
});

describe("papéis globais", () => {
  beforeAll(async () => {
    await db.delete(platformRoles).where(eq(platformRoles.role, "super_admin"));
  });

  it("aceita no máximo dois superadministradores", async () => {
    const [a, b, c] = await Promise.all([createAuthUser(db), createAuthUser(db), createAuthUser(db)]);
    await db.insert(platformRoles).values({ userId: a, role: "super_admin" });
    await db.insert(platformRoles).values({ userId: b, role: "super_admin" });
    await expect(db.insert(platformRoles).values({ userId: c, role: "super_admin" })).rejects.toThrow();
    await db.delete(platformRoles).where(eq(platformRoles.role, "super_admin"));
  });
});

describe("audit_log somente inserção", () => {
  it("não permite alterar nem apagar registros", async () => {
    const actor = await createAuthUser(db);
    await recordAudit(db, { actorId: actor, action: "teste.registro", details: { ok: true } });
    const [row] = await db.select().from(auditLog).where(eq(auditLog.actorId, actor));
    expect(row).toBeDefined();
    await expect(db.update(auditLog).set({ action: "adulterado" }).where(eq(auditLog.id, row!.id))).rejects.toThrow();
    await expect(db.delete(auditLog).where(eq(auditLog.id, row!.id))).rejects.toThrow();
    await expect(db.execute(sql`truncate public.audit_log`)).rejects.toThrow();
  });

  it("excluir a conta preserva o histórico e só remove o vínculo com a pessoa", async () => {
    const actor = await createAuthUser(db);
    await recordAudit(db, { actorId: actor, action: "teste.exclusao", targetId: "x" });
    await deleteAuthUser(db, actor);
    const rows = await db.select().from(auditLog).where(eq(auditLog.action, "teste.exclusao"));
    expect(rows.some((r) => r.actorId === null && r.targetId === "x")).toBe(true);
  });

  it("administrador Centauri não vê registros restritos; superadministrador vê", async () => {
    const admin = await createAuthUser(db);
    await recordAudit(db, { actorId: admin, action: "teste.restrito", sensitivity: "restricted" });
    const base = await loadActor(db, admin);
    const partial = await listAudit(db, { ...base, platformRoles: ["centauri_admin"] }, { limit: 200 });
    const full = await listAudit(db, { ...base, platformRoles: ["super_admin"] }, { limit: 200 });
    expect(partial.some((r) => r.action === "teste.restrito")).toBe(false);
    expect(full.some((r) => r.action === "teste.restrito")).toBe(true);
    await expect(listAudit(db, base)).rejects.toThrow(/Acesso negado/);
  });
});

describe("hierarquia de organizações", () => {
  it("escola e grupo independente não têm organização-mãe", async () => {
    const school = await createOrganization(db, { type: "school" });
    await expect(createOrganization(db, { type: "school", parentId: school })).rejects.toThrow();
    await expect(createOrganization(db, { type: "independent_group", parentId: school })).rejects.toThrow();
  });

  it("impede hierarquia com mais de 3 níveis", async () => {
    const school = await createOrganization(db, { type: "school" });
    const club = await createOrganization(db, { type: "club", parentId: school });
    const team = await createOrganization(db, { type: "team", parentId: club });
    await expect(createOrganization(db, { type: "study_group", parentId: team })).rejects.toThrow();
  });

  it("impede ciclos", async () => {
    const school = await createOrganization(db, { type: "school" });
    const club = await createOrganization(db, { type: "club", parentId: school });
    const team = await createOrganization(db, { type: "team", parentId: club });
    await expect(
      db.execute(sql`update public.organizations set parent_id = ${team}::uuid where id = ${club}::uuid`),
    ).rejects.toThrow();
  });
});

describe("loadActor", () => {
  it("monta papéis herdados: administrador da escola gerencia o clube", async () => {
    const user = await createAuthUser(db);
    const school = await createOrganization(db, { type: "school" });
    const club = await createOrganization(db, { type: "club", parentId: school });
    await db.execute(sql`
      insert into public.memberships (organization_id, user_id, role, status)
      values (${school}::uuid, ${user}::uuid, 'institutional_admin', 'active')
    `);
    const actor = await loadActor(db, user);
    expect(actor.memberships).toHaveLength(1);
    const clubRef = { id: club, type: "club" as const, ancestorIds: [school] };
    expect(decide(actor, "membership.manage", { kind: "organization", organization: clubRef }).allowed).toBe(true);
  });

  it("ignora participações removidas e trata usuário inexistente como visitante", async () => {
    const user = await createAuthUser(db);
    const school = await createOrganization(db, { type: "school" });
    await db.execute(sql`
      insert into public.memberships (organization_id, user_id, role, status)
      values (${school}::uuid, ${user}::uuid, 'institutional_admin', 'removed')
    `);
    expect((await loadActor(db, user)).memberships).toHaveLength(0);
    expect((await loadActor(db, "00000000-0000-0000-0000-000000000001")).userId).toBeNull();
  });

  it("conta bloqueada perde permissões", async () => {
    const user = await createAuthUser(db);
    await db.insert(platformRoles).values({ userId: user, role: "centauri_admin" });
    await db.update(profiles).set({ status: "blocked" }).where(eq(profiles.id, user));
    const actor = await loadActor(db, user);
    expect(decide(actor, "admin.panel.access").allowed).toBe(false);
  });
});
