import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { memberships, platformRoles, profiles, sealEvaluators } from "@/lib/db/schema";
import { parseInput } from "@/lib/validation";
import { userEntitlements } from "@/modules/affiliations";
import { recordAudit } from "@/modules/audit";
import { ageBandOf } from "@/modules/minors";
import { loadAncestors } from "@/modules/organizations";
import { ANONYMOUS, type Actor } from "@/modules/permissions";

/**
 * Monta o Actor (papéis globais, participações e direitos) de um usuário a partir
 * do banco. Conta inexistente vira visitante; conta bloqueada mantém status
 * "blocked" e a camada de permissões nega tudo menos leitura pública.
 */
export async function loadActor(db: Db, userId: string | null): Promise<Actor> {
  if (!userId) return ANONYMOUS;
  const [profile] = await db
    .select({ status: profiles.status, postingSuspendedUntil: profiles.postingSuspendedUntil })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);
  if (!profile) return ANONYMOUS;

  const [roles, mships, evaluator, ageBand] = await Promise.all([
    db.select({ role: platformRoles.role }).from(platformRoles).where(eq(platformRoles.userId, userId)),
    db
      .select({ organizationId: memberships.organizationId, role: memberships.role, status: memberships.status })
      .from(memberships)
      .where(and(eq(memberships.userId, userId), ne(memberships.status, "removed"))),
    db.select({ userId: sealEvaluators.userId }).from(sealEvaluators).where(eq(sealEvaluators.userId, userId)).limit(1),
    // D-045: faixa de idade (só contas de menores têm data de nascimento).
    ageBandOf(db, userId),
  ]);
  const ancestors = await loadAncestors(db, [...new Set(mships.map((m) => m.organizationId))]);
  // Direitos de filiação: individual ou de organização (ou de uma acima dela) em que participa ativamente.
  const activeChains = mships
    .filter((m) => m.status === "active")
    .map((m) => [m.organizationId, ...(ancestors.get(m.organizationId) ?? [])]);
  const entitlements = await userEntitlements(db, userId, activeChains);

  return {
    userId,
    status: profile.status,
    platformRoles: roles.map((r) => r.role),
    memberships: mships.map((m) => ({
      organizationId: m.organizationId,
      organizationAncestorIds: ancestors.get(m.organizationId) ?? [],
      role: m.role,
      status: m.status,
    })),
    entitlements,
    isSealEvaluator: evaluator.length > 0,
    postingSuspendedUntil: profile.postingSuspendedUntil,
    ageBand,
  };
}

export async function getOwnProfile(db: Db, actor: Actor) {
  if (!actor.userId) return null;
  const [row] = await db.select().from(profiles).where(eq(profiles.id, actor.userId)).limit(1);
  return row ?? null;
}

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(2, "Informe pelo menos 2 caracteres.").max(80, "Use no máximo 80 caracteres."),
  /** Nome completo, privado: aparece só para a própria pessoa e na carteirinha (D-036). */
  fullName: z
    .string()
    .trim()
    .min(3, "Informe o nome completo.")
    .max(120, "Use no máximo 120 caracteres.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  municipalityIbge: z
    .string()
    .trim()
    .regex(/^\d{7}$/, "O código IBGE do município tem 7 dígitos.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  bio: z.string().trim().max(500, "Use no máximo 500 caracteres.").optional(),
  /** Mostrar biografia e participações para outros usuários cadastrados (oculto por padrão). */
  profilePublic: z.boolean().optional(),
});
export type ProfileUpdateInput = z.input<typeof profileUpdateSchema>;

/** O próprio usuário atualiza seu perfil básico. */
export async function updateOwnProfile(db: Db, actor: Actor, input: ProfileUpdateInput): Promise<void> {
  await db.transaction((tx) => updateOwnProfileInTx(tx, actor, input));
}

async function updateOwnProfileInTx(db: Db, actor: Actor, input: ProfileUpdateInput) {
  if (!actor.userId || actor.status !== "active") throw new Error("Acesso negado");
  const data = parseInput(profileUpdateSchema, input);
  // D-045: perfil de menor fica sempre oculto (o banco também recusa).
  const minor = actor.ageBand === "teen" || actor.ageBand === "child";
  if (minor && data.profilePublic) {
    throw new DomainError("minor_profile", "Perfis de menores de idade ficam sempre ocultos.");
  }
  await db
    .update(profiles)
    .set({
      displayName: data.displayName,
      ...(input.fullName === undefined ? {} : { fullName: data.fullName ?? null }),
      municipalityIbge: data.municipalityIbge ?? null,
      bio: data.bio ? data.bio : null,
      ...(data.profilePublic === undefined ? {} : { profilePublic: data.profilePublic }),
    })
    .where(eq(profiles.id, actor.userId));
  await recordAudit(db, {
    actorId: actor.userId,
    action: "profile.update",
    targetType: "user",
    targetId: actor.userId,
    details: { fields: Object.keys(data) },
  });
}

/** Versão dos termos aceitos no cadastro: rascunho publicado em 12/12/2026, em revisão jurídica (D-045). */
export const TERMS_VERSION = "rascunho-2026-12-12";

export const signUpSchema = z.object({
  displayName: z.string().trim().min(2, "Informe seu nome.").max(80, "Use no máximo 80 caracteres."),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido."),
  password: z
    .string()
    .min(8, "A senha precisa de pelo menos 8 caracteres.")
    .max(72, "Use no máximo 72 caracteres.")
    .regex(/[A-Za-z]/, "Use pelo menos uma letra.")
    .regex(/\d/, "Use pelo menos um número."),
  ageDeclaration: z.literal("on", { error: "O cadastro está aberto apenas para maiores de 18 anos nesta fase." }),
  acceptTerms: z.literal("on", { error: "É preciso aceitar os termos para continuar." }),
});

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido."),
  password: z.string().min(1, "Informe a senha."),
});

export const emailSchema = z.object({
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido."),
});

export const newPasswordSchema = z
  .object({
    password: signUpSchema.shape.password,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "As senhas não conferem.", path: ["confirm"] });

/**
 * Perfil visto por outro usuário cadastrado. Perfis são ocultos por padrão:
 * sem a opção "perfil visível", aparece só o nome. Visitantes não veem perfis.
 */
export async function getPublicProfile(db: Db, viewer: Actor, userId: string) {
  if (!viewer.userId) return null;
  if (!z.string().uuid().safeParse(userId).success) return null;
  const [row] = await db
    .select({
      id: profiles.id,
      displayName: profiles.displayName,
      bio: profiles.bio,
      profilePublic: profiles.profilePublic,
      status: profiles.status,
      createdAt: profiles.createdAt,
    })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);
  if (!row) return null;
  const isSelf = viewer.userId === userId;
  const full = row.profilePublic || isSelf;
  return {
    id: row.id,
    displayName: row.displayName,
    isSelf,
    full,
    bio: full ? row.bio : null,
    createdAt: full ? row.createdAt : null,
  };
}

export { cardEligible, getMemberCard, pickCardOrganization, setCardOrganization } from "./member-card";
export {
  clearSignInFailures,
  clientIp,
  isSignInBlocked,
  purgeSignInFailures,
  recordSignInFailure,
  SIGN_IN_LIMITS,
  SIGN_IN_WINDOW_MS,
  signInKeyHash,
} from "./sign-in-throttle";
