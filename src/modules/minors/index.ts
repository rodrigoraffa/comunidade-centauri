import { createHash, randomBytes } from "node:crypto";
import { and, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import {
  consents,
  GUARDIAN_RELATIONSHIPS,
  memberships,
  minorAccounts,
  organizations,
  platformFlags,
  profiles,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { authorize, type Actor, type AgeBand } from "@/modules/permissions";

/**
 * D-045: contas de menores de idade com aprovação do responsável.
 *
 * Tudo depende da chave `minors_signup` (tabela platform_flags), desligada por padrão
 * até a revisão jurídica. Com a chave desligada o gatilho de cadastro recusa menores.
 */

/** Versão do texto de consentimento do responsável (muda quando a advogada aprovar). */
export const GUARDIAN_CONSENT_VERSION = "rascunho-2026-12-12";

/** Dias de validade do link enviado ao responsável. */
export const GUARDIAN_LINK_DAYS = 30;

export const RELATIONSHIP_LABELS: Record<(typeof GUARDIAN_RELATIONSHIPS)[number], string> = {
  mother: "Mãe",
  father: "Pai",
  tutor: "Tutor(a)",
  legal_guardian: "Guardiã(o) legal",
  other_legal: "Outro responsável legal",
};

export const AGE_BAND_LABELS: Record<AgeBand, string> = {
  child: "Criança (até 11 anos)",
  teen: "Adolescente (12 a 17 anos)",
  adult: "Adulto",
};

/** Idade completa em anos numa data (fuso de São Paulo não importa para datas puras). */
export function ageOn(birthDate: string, today: Date = new Date()): number {
  const [y, m, d] = birthDate.split("-").map(Number) as [number, number, number];
  const ty = today.getUTCFullYear();
  const tm = today.getUTCMonth() + 1;
  const td = today.getUTCDate();
  let age = ty - y;
  if (tm < m || (tm === m && td < d)) age--;
  return age;
}

/** Faixa de idade: criança (< 12, ECA art. 2º), adolescente (12 a 17) ou adulto. */
export function ageBandFor(birthDate: string, today: Date = new Date()): AgeBand {
  const age = ageOn(birthDate, today);
  if (age < 12) return "child";
  if (age < 18) return "teen";
  return "adult";
}

/**
 * Chave do cadastro de menores e idade mínima aceita (só o superadministrador muda,
 * via SQL). Sem a linha, desligado e só adultos.
 */
export async function minorsSignupConfig(db: Db): Promise<{ enabled: boolean; minAge: number }> {
  const [row] = await db
    .select({ enabled: platformFlags.enabled, minAge: platformFlags.minAge })
    .from(platformFlags)
    .where(eq(platformFlags.key, "minors_signup"))
    .limit(1);
  return { enabled: row?.enabled ?? false, minAge: row?.minAge ?? 18 };
}

export async function minorsSignupEnabled(db: Db): Promise<boolean> {
  const c = await minorsSignupConfig(db);
  return c.enabled && c.minAge < 18;
}

/** Faixa de idade de um usuário (adulto quando não há conta de menor). */
export async function ageBandOf(db: Db, userId: string): Promise<AgeBand> {
  const [row] = await db
    .select({ birthDate: minorAccounts.birthDate })
    .from(minorAccounts)
    .where(eq(minorAccounts.userId, userId))
    .limit(1);
  return row ? ageBandFor(row.birthDate) : "adult";
}

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de nascimento.")
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Data inválida.");

/** Campos extras do cadastro de menor (os demais vêm do cadastro comum). */
export const minorSignUpFieldsSchema = z.object({
  birthDate: isoDate.refine((v) => {
    const age = ageOn(v);
    return age >= 0 && age < 18 && Date.parse(`${v}T00:00:00Z`) <= Date.now();
  }, "Este cadastro é para quem tem menos de 18 anos."),
  guardianEmail: z.string().trim().toLowerCase().email("Informe o e-mail do seu responsável."),
});

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function getMinorAccount(db: Db, userId: string) {
  const [row] = await db.select().from(minorAccounts).where(eq(minorAccounts.userId, userId)).limit(1);
  return row ?? null;
}

/**
 * O próprio menor gera (ou troca) o link para mandar ao responsável. Vale 30 dias e
 * aparece só uma vez; o banco guarda o hash. Também serve para pedir de novo depois
 * de uma recusa ou de o responsável retirar a aprovação.
 */
export async function issueGuardianLink(
  db: Db,
  actor: Actor,
  input: { guardianEmail?: string; ownEmail?: string | null } = {},
): Promise<{ token: string; expiresAt: Date; guardianEmail: string }> {
  const userId = actor.userId;
  if (!userId) throw new DomainError("auth", "Entre na sua conta.");
  const minor = await getMinorAccount(db, userId);
  if (!minor || actor.status !== "pending_guardian") {
    throw new DomainError("not_pending", "Esta conta não está aguardando aprovação de um responsável.");
  }
  // O menor pode corrigir o e-mail do responsável enquanto a conta está parada.
  const guardianEmail = input.guardianEmail
    ? parseInput(minorSignUpFieldsSchema.pick({ guardianEmail: true }), { guardianEmail: input.guardianEmail })
        .guardianEmail
    : minor.guardianEmail;
  if (input.ownEmail && guardianEmail.toLowerCase() === input.ownEmail.trim().toLowerCase()) {
    throw new DomainError("own_email", "Use o e-mail do seu responsável, diferente do seu.");
  }
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + GUARDIAN_LINK_DAYS * 86_400_000);
  await db.transaction(async (tx) => {
    await tx
      .update(minorAccounts)
      .set({ tokenHash: hashToken(token), tokenExpiresAt: expiresAt, consentStatus: "pending", guardianEmail })
      .where(eq(minorAccounts.userId, userId));
    await recordAudit(tx, {
      actorId: userId,
      action: "minor.guardian_link.issue",
      targetType: "user",
      targetId: userId,
      details: { guardianEmailChanged: guardianEmail.toLowerCase() !== minor.guardianEmail.toLowerCase() },
    });
  });
  return { token, expiresAt, guardianEmail };
}

/** Pedido de aprovação aberto pelo link (sem dados além do necessário para decidir). */
export async function getConsentRequest(db: Db, token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const [row] = await db
    .select({
      userId: minorAccounts.userId,
      birthDate: minorAccounts.birthDate,
      guardianEmail: minorAccounts.guardianEmail,
      consentStatus: minorAccounts.consentStatus,
      tokenExpiresAt: minorAccounts.tokenExpiresAt,
      displayName: profiles.displayName,
    })
    .from(minorAccounts)
    .innerJoin(profiles, eq(profiles.id, minorAccounts.userId))
    .where(eq(minorAccounts.tokenHash, hashToken(token)))
    .limit(1);
  if (!row) return null;
  const valid = row.consentStatus === "pending" && !!row.tokenExpiresAt && row.tokenExpiresAt.getTime() > Date.now();
  return { ...row, ageBand: ageBandFor(row.birthDate), valid };
}

export const guardianDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("approve"),
    token: z.string().min(20).max(100),
    guardianName: z.string().trim().min(3, "Informe seu nome completo.").max(120, "Use no máximo 120 caracteres."),
    relationship: z.enum(GUARDIAN_RELATIONSHIPS, { error: "Escolha o parentesco." }),
    birthDateConfirmed: z.literal("on", { error: "Confirme a data de nascimento." }),
    declaration: z.literal("on", { error: "É preciso declarar que você é o responsável legal." }),
    consent: z.literal("on", { error: "É preciso autorizar o tratamento dos dados para aprovar." }),
  }),
  z.object({ decision: z.literal("decline"), token: z.string().min(20).max(100) }),
]);
export type GuardianDecisionInput = z.input<typeof guardianDecisionSchema>;

/**
 * O responsável aprova ou recusa a conta do menor. Exige conta de adulto ativa e
 * que o e-mail confirmado da sessão seja o mesmo que o menor informou (art. 14,
 * §5º, LGPD: esforço razoável para verificar quem consente).
 */
export async function decideGuardianConsent(
  db: Db,
  actor: Actor,
  sessionEmail: string | null,
  input: GuardianDecisionInput,
): Promise<"approved" | "declined"> {
  authorize(actor, "guardian_consent.decide");
  const data = parseInput(guardianDecisionSchema, input);
  const request = await getConsentRequest(db, data.token);
  if (!request || !request.valid) {
    throw new DomainError("invalid_link", "Este link não vale mais. Peça um novo ao menor.");
  }
  if (!sessionEmail || sessionEmail.trim().toLowerCase() !== request.guardianEmail.toLowerCase()) {
    throw new DomainError(
      "wrong_email",
      "Entre com a conta do e-mail que o menor informou como responsável para decidir.",
    );
  }
  if (request.userId === actor.userId) throw new DomainError("self", "Você não pode aprovar a própria conta.");
  // Quem tem conta de menor não aprova (a política já nega pela faixa; aqui confere no banco).
  if ((await ageBandOf(db, actor.userId!)) !== "adult") {
    throw new DomainError("minor", "Só um adulto pode aprovar a conta.");
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    if (data.decision === "approve") {
      const updated = await tx
        .update(minorAccounts)
        .set({
          consentStatus: "approved",
          guardianUserId: actor.userId,
          guardianName: data.guardianName,
          guardianRelationship: data.relationship,
          consentVersion: GUARDIAN_CONSENT_VERSION,
          decidedAt: now,
          tokenHash: null,
          tokenExpiresAt: null,
        })
        .where(and(eq(minorAccounts.userId, request.userId), eq(minorAccounts.consentStatus, "pending")))
        .returning({ userId: minorAccounts.userId });
      if (updated.length === 0) throw new DomainError("invalid_link", "Este pedido já foi decidido.");
      await tx
        .update(profiles)
        .set({ status: "active" })
        .where(and(eq(profiles.id, request.userId), eq(profiles.status, "pending_guardian")));
    } else {
      await tx
        .update(minorAccounts)
        .set({ consentStatus: "declined", decidedAt: now, tokenHash: null, tokenExpiresAt: null })
        .where(and(eq(minorAccounts.userId, request.userId), eq(minorAccounts.consentStatus, "pending")));
    }
    await tx.insert(consents).values({
      userId: request.userId,
      kind: "guardian_consent",
      documentVersion: GUARDIAN_CONSENT_VERSION,
      granted: data.decision === "approve",
    });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: data.decision === "approve" ? "minor.guardian_consent.approve" : "minor.guardian_consent.decline",
      targetType: "user",
      targetId: request.userId,
      details:
        data.decision === "approve" ? { relationship: data.relationship, version: GUARDIAN_CONSENT_VERSION } : {},
      sensitivity: "restricted",
    });
  });
  return data.decision === "approve" ? "approved" : "declined";
}

/** Painel do responsável: menores ligados à conta, com escolas e clubes de que participam. */
export async function listGuardianMinors(db: Db, actor: Actor) {
  authorize(actor, "guardian_panel.view");
  const rows = await db
    .select({
      userId: minorAccounts.userId,
      birthDate: minorAccounts.birthDate,
      consentStatus: minorAccounts.consentStatus,
      decidedAt: minorAccounts.decidedAt,
      relationship: minorAccounts.guardianRelationship,
      displayName: profiles.displayName,
      status: profiles.status,
    })
    .from(minorAccounts)
    .innerJoin(profiles, eq(profiles.id, minorAccounts.userId))
    .where(eq(minorAccounts.guardianUserId, actor.userId!));
  if (rows.length === 0) return [];
  const orgs = await db
    .select({ userId: memberships.userId, name: organizations.name })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(
      and(
        inArray(
          memberships.userId,
          rows.map((r) => r.userId),
        ),
        ne(memberships.status, "removed"),
      ),
    );
  return rows.map((r) => ({
    ...r,
    ageBand: ageBandFor(r.birthDate),
    organizations: orgs.filter((o) => o.userId === r.userId).map((o) => o.name),
  }));
}

/** O responsável retira a aprovação: a conta do menor para na hora (dados ficam guardados). */
export async function revokeGuardianConsent(db: Db, actor: Actor, minorUserId: string): Promise<void> {
  authorize(actor, "guardian_panel.view");
  if (!z.string().uuid().safeParse(minorUserId).success) throw new DomainError("not_found", "Conta não encontrada.");
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(minorAccounts)
      .set({ consentStatus: "revoked", decidedAt: new Date(), tokenHash: null, tokenExpiresAt: null })
      .where(
        and(
          eq(minorAccounts.userId, minorUserId),
          eq(minorAccounts.guardianUserId, actor.userId!),
          eq(minorAccounts.consentStatus, "approved"),
        ),
      )
      .returning({ birthDate: minorAccounts.birthDate });
    if (updated.length === 0) throw new DomainError("not_found", "Conta não encontrada ou já sem aprovação.");
    // Quem já fez 18 anos segue com a conta: a retirada só para contas de menores.
    if (ageBandFor(updated[0]!.birthDate) !== "adult") {
      await tx
        .update(profiles)
        .set({ status: "pending_guardian" })
        .where(and(eq(profiles.id, minorUserId), eq(profiles.status, "active")));
    }
    await tx.insert(consents).values({
      userId: minorUserId,
      kind: "guardian_consent",
      documentVersion: GUARDIAN_CONSENT_VERSION,
      granted: false,
    });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "minor.guardian_consent.revoke",
      targetType: "user",
      targetId: minorUserId,
      sensitivity: "restricted",
    });
  });
}

/** O responsável tem algum menor ligado à conta? (para mostrar o link do painel) */
export async function isGuardian(db: Db, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ userId: minorAccounts.userId })
    .from(minorAccounts)
    .where(eq(minorAccounts.guardianUserId, userId))
    .limit(1);
  return !!row;
}
