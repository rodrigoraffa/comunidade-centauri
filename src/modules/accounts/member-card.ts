/**
 * Página do membro e carteirinha virtual (D-036).
 *
 * Reúne o que a própria pessoa vê sobre si: nome completo (privado), nome de
 * exibição, desde quando é membro, papéis na plataforma, organizações e
 * filiação. A carteirinha mostra uma organização escolhida pela pessoa entre as
 * que participa. A categoria do clube vem da gamificação por pontos (D-037);
 * escolas não têm categoria própria.
 */
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { platformRoles, profiles } from "@/lib/db/schema";
import { ValidationError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { myAffiliations } from "@/modules/affiliations";
import { recordAudit } from "@/modules/audit";
import { getOrganizationCategory } from "@/modules/gamification";
import { listMyOrganizations } from "@/modules/organizations";
import type { Actor, OrganizationType } from "@/modules/permissions";

/** Ordem de preferência quando a pessoa ainda não escolheu a organização da carteirinha. */
const CARD_TYPE_ORDER: readonly OrganizationType[] = [
  "club",
  "superclub",
  "independent_group",
  "team",
  "study_group",
  "school",
];

type MyOrganization = Awaited<ReturnType<typeof listMyOrganizations>>[number];

/** Organizações que podem aparecer na carteirinha: participação e organização ativas. */
export function cardEligible(rows: readonly MyOrganization[]): MyOrganization[] {
  return rows.filter((r) => r.status === "active" && r.orgStatus === "active");
}

/** Organização da carteirinha: a escolhida, se ainda valer; senão a primeira pela ordem de tipos. */
export function pickCardOrganization(rows: readonly MyOrganization[], chosenId: string | null): MyOrganization | null {
  const eligible = cardEligible(rows);
  const chosen = chosenId ? eligible.find((r) => r.id === chosenId) : undefined;
  if (chosen) return chosen;
  const rank = (t: OrganizationType) => {
    const i = CARD_TYPE_ORDER.indexOf(t);
    return i === -1 ? CARD_TYPE_ORDER.length : i;
  };
  return [...eligible].sort((a, b) => rank(a.type) - rank(b.type) || a.name.localeCompare(b.name, "pt-BR"))[0] ?? null;
}

export async function getMemberCard(db: Db, actor: Actor, now = new Date()) {
  if (!actor.userId) return null;
  const [profile] = await db.select().from(profiles).where(eq(profiles.id, actor.userId)).limit(1);
  if (!profile) return null;
  const [roles, organizations, affiliations] = await Promise.all([
    db.select({ role: platformRoles.role }).from(platformRoles).where(eq(platformRoles.userId, actor.userId)),
    listMyOrganizations(db, actor),
    myAffiliations(db, actor, now),
  ]);
  const card = pickCardOrganization(organizations, profile.cardOrganizationId);
  const category = card ? await getOrganizationCategory(db, card.id, now) : null;
  const activeAffiliations = affiliations
    .filter((a) => a.current)
    .map((a) => ({ label: a.label, planName: a.current!.plan.name, endsAt: a.current!.aff.endsAt! }));
  return {
    fullName: profile.fullName,
    displayName: profile.displayName,
    memberSince: profile.createdAt,
    platformRoles: roles.map((r) => r.role),
    organizations,
    eligibleOrganizations: cardEligible(organizations),
    cardOrganization: card,
    /** Categoria gamificada do clube (D-037); null para escolas ou sem clube. */
    category,
    affiliations: activeAffiliations,
  };
}

const cardOrganizationSchema = z.object({
  organizationId: z.string().uuid("Escolha uma organização da lista."),
});

/** A pessoa escolhe qual das suas organizações aparece na carteirinha. */
export async function setCardOrganization(db: Db, actor: Actor, input: z.input<typeof cardOrganizationSchema>) {
  if (!actor.userId || actor.status !== "active") throw new Error("Acesso negado");
  const data = parseInput(cardOrganizationSchema, input);
  const eligible = cardEligible(await listMyOrganizations(db, actor));
  if (!eligible.some((r) => r.id === data.organizationId)) {
    throw new ValidationError({ organizationId: ["Você só pode escolher uma organização da qual participa."] });
  }
  await db.transaction(async (tx) => {
    await tx
      .update(profiles)
      .set({ cardOrganizationId: data.organizationId })
      .where(and(eq(profiles.id, actor.userId!)));
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "profile.card_organization",
      targetType: "organization",
      targetId: data.organizationId,
    });
  });
}
