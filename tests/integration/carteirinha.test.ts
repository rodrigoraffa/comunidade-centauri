/** Página do membro e carteirinha virtual (D-036). */
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { auditLog, platformRoles, profiles } from "@/lib/db/schema";
import { ValidationError } from "@/lib/errors";
import { getMemberCard, loadActor, setCardOrganization, updateOwnProfile } from "@/modules/accounts";
import { createIndependentGroup } from "@/modules/organizations";
import { ANONYMOUS } from "@/modules/permissions";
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

const actorOf = (id: string) => loadActor(db, id);

describe("carteirinha de membro", () => {
  it("visitante não tem carteirinha", async () => {
    expect(await getMemberCard(db, ANONYMOUS)).toBeNull();
  });

  it("mostra nome de exibição até a pessoa informar o nome completo, que fica privado", async () => {
    const id = await createAuthUser(db, { displayName: "Ana Céu" });
    const before = await getMemberCard(db, await actorOf(id));
    expect(before?.fullName).toBeNull();
    expect(before?.displayName).toBe("Ana Céu");
    expect(before?.cardOrganization).toBeNull();
    expect(before?.category).toBeNull();

    await updateOwnProfile(db, await actorOf(id), { displayName: "Ana Céu", fullName: "Ana Maria do Céu" });
    expect((await getMemberCard(db, await actorOf(id)))?.fullName).toBe("Ana Maria do Céu");

    // Atualizar o perfil sem o campo não apaga o nome completo.
    await updateOwnProfile(db, await actorOf(id), { displayName: "Ana" });
    expect((await getMemberCard(db, await actorOf(id)))?.fullName).toBe("Ana Maria do Céu");

    await expect(updateOwnProfile(db, await actorOf(id), { displayName: "Ana", fullName: "A" })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("escolhe a organização da carteirinha só entre as que a pessoa participa, com auditoria", async () => {
    const id = await createAuthUser(db);
    const other = await createAuthUser(db);
    const a = await groupLedBy(id, { name: `Grupo A ${Date.now()}` });
    const b = await groupLedBy(id, { name: `Grupo B ${Date.now()}` });
    const foreign = await groupLedBy(other, { name: `Grupo C ${Date.now()}` });

    const card = await getMemberCard(db, await actorOf(id));
    expect(card?.eligibleOrganizations.map((o) => o.id).sort()).toEqual([a.id, b.id].sort());
    expect(card?.cardOrganization?.role).toBe("group_admin");

    await setCardOrganization(db, await actorOf(id), { organizationId: b.id });
    expect((await getMemberCard(db, await actorOf(id)))?.cardOrganization?.id).toBe(b.id);
    const [log] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.actorId, id), eq(auditLog.action, "profile.card_organization")));
    expect(log?.targetId).toBe(b.id);

    await expect(setCardOrganization(db, await actorOf(id), { organizationId: foreign.id })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(setCardOrganization(db, ANONYMOUS, { organizationId: a.id })).rejects.toThrow(/Acesso negado/);
    const [row] = await db.select().from(profiles).where(eq(profiles.id, id));
    expect(row?.cardOrganizationId).toBe(b.id);
  });
});
