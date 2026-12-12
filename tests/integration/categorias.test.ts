/** Categorias gamificadas dos clubes (D-037). */
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import {
  forumCategories,
  forums,
  memberships,
  organizationScoreHistory,
  organizationScores,
  profiles,
  topics,
  platformRoles,
} from "@/lib/db/schema";
import { getMemberCard, loadActor } from "@/modules/accounts";
import { countActivity, getOrganizationCategory, recomputeOrganizationScores } from "@/modules/gamification";
import { createIndependentGroup, requestSchool } from "@/modules/organizations";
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

const DAY = 86_400_000;

describe("categorias dos clubes", () => {
  it("conta só atividade de membros ativos nos últimos 12 meses e desconta conteúdo ocultado", async () => {
    const now = new Date();
    const owner = await createAuthUser(db);
    const member = await createAuthUser(db);
    const suspended = await createAuthUser(db);
    const outsider = await createAuthUser(db);
    const group = await groupLedBy(owner, { name: `Grupo Pontos ${Date.now()}` });
    await db.insert(memberships).values([
      { organizationId: group.id, userId: member, role: "member", status: "active" },
      { organizationId: group.id, userId: suspended, role: "member", status: "active" },
    ]);
    await db
      .update(profiles)
      .set({ postingSuspendedUntil: new Date(now.getTime() + 7 * DAY) })
      .where(eq(profiles.id, suspended));

    const [cat] = await db.select().from(forumCategories).limit(1);
    const [forum] = await db
      .insert(forums)
      .values({ name: `Fórum pontos ${Date.now()}`, categoryId: cat!.id })
      .returning();
    await db.insert(topics).values([
      { forumId: forum!.id, authorId: owner, title: "Tópico um" },
      { forumId: forum!.id, authorId: member, title: "Tópico dois" },
      { forumId: forum!.id, authorId: member, title: "Tópico três", hiddenAt: now, hiddenReason: "teste" },
      { forumId: forum!.id, authorId: member, title: "antigo", createdAt: new Date(now.getTime() - 400 * DAY) },
      { forumId: forum!.id, authorId: suspended, title: "suspenso" },
      { forumId: forum!.id, authorId: outsider, title: "de fora" },
    ]);

    const counts = (await countActivity(db, now, [group.id])).get(group.id)!;
    expect(counts).toMatchObject({ members: 2, forumPosts: 2, hiddenContent: 1, affiliationActive: false });

    // 2 membros × 2 + 2 mensagens − 5 = 1 ponto.
    const cat1 = await getOrganizationCategory(db, group.id, now);
    expect(cat1).toMatchObject({ category: "Nebulosa", points: 1, next: { name: "Protoestrela", missing: 49 } });
    expect(cat1?.computedAt).toBeNull();

    await recomputeOrganizationScores(db, now);
    const [stored] = await db.select().from(organizationScores).where(eq(organizationScores.organizationId, group.id));
    expect(stored).toMatchObject({ points: 1, category: "Nebulosa" });
    const history = await db
      .select()
      .from(organizationScoreHistory)
      .where(eq(organizationScoreHistory.organizationId, group.id));
    expect(history.length).toBeGreaterThanOrEqual(1);
    await expect(
      db.update(organizationScoreHistory).set({ points: 999 }).where(eq(organizationScoreHistory.id, history[0]!.id)),
    ).rejects.toThrow();

    // A carteirinha do membro mostra a categoria gravada.
    const card = await getMemberCard(db, await loadActor(db, member), now);
    expect(card?.category?.category).toBe("Nebulosa");
  });

  it("escolas não têm categoria própria", async () => {
    const requester = await createAuthUser(db);
    const inep = String(Math.floor(10_000_000 + Math.random() * 89_999_999));
    const school = await schoolLedBy(requester, { name: "Escola Pontos", inepCode: inep });
    expect(await getOrganizationCategory(db, school.id)).toBeNull();
    expect((await countActivity(db, new Date(), [school.id])).size).toBe(0);
  });
});
