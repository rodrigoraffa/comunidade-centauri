import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auditLog, platformRoles, profiles } from "@/lib/db/schema";
import { loadActor } from "@/modules/accounts";
import { getAdminStats, listUsers, setPlatformRole, setUserBlocked } from "@/modules/admin";
import { ForbiddenError } from "@/modules/permissions";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

async function userWithRole(role?: "moderator" | "centauri_admin" | "super_admin") {
  const id = await createAuthUser(db);
  if (role) await db.insert(platformRoles).values({ userId: id, role });
  return id;
}

beforeEach(async () => {
  await db.delete(platformRoles).where(eq(platformRoles.role, "super_admin"));
});

describe("painel: acesso", () => {
  it("cadastrado e moderador não acessam indicadores nem lista de usuários", async () => {
    for (const role of [undefined, "moderator"] as const) {
      const actor = await loadActor(db, await userWithRole(role));
      await expect(getAdminStats(db, actor)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(listUsers(db, actor)).rejects.toBeInstanceOf(ForbiddenError);
    }
  });

  it("administrador Centauri lista e busca usuários", async () => {
    const admin = await loadActor(db, await userWithRole("centauri_admin"));
    const target = await createAuthUser(db, { displayName: "Zélia Busca Única" });
    const result = await listUsers(db, admin, { q: "Busca Única" });
    expect(result.rows.map((r) => r.id)).toContain(target);
    expect(result.total).toBeGreaterThanOrEqual(1);
    const stats = await getAdminStats(db, admin);
    expect(stats.users).toBeGreaterThan(0);
  });

  it("busca trata % e _ como texto", async () => {
    const admin = await loadActor(db, await userWithRole("centauri_admin"));
    const result = await listUsers(db, admin, { q: "%%%_" });
    expect(result.rows).toHaveLength(0);
  });
});

describe("painel: bloqueio de contas", () => {
  it("administrador Centauri bloqueia e desbloqueia com motivo, e fica auditado", async () => {
    const adminId = await userWithRole("centauri_admin");
    const admin = await loadActor(db, adminId);
    const target = await createAuthUser(db);
    await setUserBlocked(db, admin, { userId: target, blocked: true, reason: "Teste de bloqueio" });
    expect((await db.select().from(profiles).where(eq(profiles.id, target)))[0]?.status).toBe("blocked");
    await setUserBlocked(db, admin, { userId: target, blocked: false });
    expect((await db.select().from(profiles).where(eq(profiles.id, target)))[0]?.status).toBe("active");
    const logs = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, adminId), eq(auditLog.targetId, target)));
    expect(logs.map((l) => l.action).sort()).toEqual(["user.block", "user.unblock"]);
  });

  it("exige motivo, não bloqueia a si mesmo e só superadministrador bloqueia quem tem papel global", async () => {
    const adminId = await userWithRole("centauri_admin");
    const admin = await loadActor(db, adminId);
    const target = await createAuthUser(db);
    await expect(setUserBlocked(db, admin, { userId: target, blocked: true })).rejects.toThrow(/motivo/);
    await expect(setUserBlocked(db, admin, { userId: adminId, blocked: true, reason: "x" })).rejects.toThrow(/própria/);
    const otherAdmin = await userWithRole("moderator");
    await expect(setUserBlocked(db, admin, { userId: otherAdmin, blocked: true, reason: "x" })).rejects.toThrow(
      /superadministrador/,
    );
    const superAdmin = await loadActor(db, await userWithRole("super_admin"));
    await setUserBlocked(db, superAdmin, { userId: otherAdmin, blocked: true, reason: "x" });
  });

  it("moderador não bloqueia", async () => {
    const mod = await loadActor(db, await userWithRole("moderator"));
    await expect(
      setUserBlocked(db, mod, { userId: await createAuthUser(db), blocked: true, reason: "x" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("painel: papéis globais", () => {
  it("só superadministrador concede papéis, e o registro é restrito", async () => {
    const superId = await userWithRole("super_admin");
    const superAdmin = await loadActor(db, superId);
    const target = await createAuthUser(db);
    await setPlatformRole(db, superAdmin, { userId: target, role: "moderator", grant: true });
    expect((await loadActor(db, target)).platformRoles).toEqual(["moderator"]);
    const [log] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, superId), eq(auditLog.targetId, target)));
    expect(log?.action).toBe("platform_role.grant");
    expect(log?.sensitivity).toBe("restricted");

    await setPlatformRole(db, superAdmin, { userId: target, role: "moderator", grant: false });
    expect((await loadActor(db, target)).platformRoles).toEqual([]);

    const admin = await loadActor(db, await userWithRole("centauri_admin"));
    await expect(setPlatformRole(db, admin, { userId: target, role: "moderator", grant: true })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it("não remove o próprio superadministrador e respeita o limite de dois", async () => {
    const superId = await userWithRole("super_admin");
    const superAdmin = await loadActor(db, superId);
    await expect(
      setPlatformRole(db, superAdmin, { userId: superId, role: "super_admin", grant: false }),
    ).rejects.toThrow(/próprio/);
    await setPlatformRole(db, superAdmin, { userId: await createAuthUser(db), role: "super_admin", grant: true });
    const third = await createAuthUser(db);
    await expect(setPlatformRole(db, superAdmin, { userId: third, role: "super_admin", grant: true })).rejects.toThrow(
      /Limite de dois/,
    );
    // A transação foi desfeita: nenhum registro de auditoria da tentativa recusada.
    const logs = await db.execute(sql`select 1 from public.audit_log where target_id = ${third}`);
    expect(logs).toHaveLength(0);
  });

  it("rejeita entrada inválida", async () => {
    const superAdmin = await loadActor(db, await userWithRole("super_admin"));
    await expect(
      setPlatformRole(db, superAdmin, { userId: "não-é-uuid", role: "moderator", grant: true }),
    ).rejects.toThrow(/Verifique/);
  });
});
