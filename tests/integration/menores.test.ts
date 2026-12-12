/**
 * D-045: cadastro de menores com aprovação do responsável (banco + serviço).
 */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/db";
import { auditLog, consents, minorAccounts, platformFlags, profiles } from "@/lib/db/schema";
import { loadActor, updateOwnProfile } from "@/modules/accounts";
import {
  decideGuardianConsent,
  getConsentRequest,
  issueGuardianLink,
  listGuardianMinors,
  minorsSignupConfig,
  minorsSignupEnabled,
  revokeGuardianConsent,
} from "@/modules/minors";
import { decide } from "@/modules/permissions";
import { createAuthUser, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();

const emailOf = (id: string) => `teste-${id}@exemplo.test`;

function yearsAgo(years: number, days = 0): string {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - years);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

async function setFlag(enabled: boolean, minAge = 0) {
  await db.update(platformFlags).set({ enabled, minAge }).where(eq(platformFlags.key, "minors_signup"));
}

/** Cria a conta como o Supabase Auth faria no cadastro de menor. */
async function createMinorUser(d: Database, birthDate: string, guardianEmail: string, email?: string) {
  const id = randomUUID();
  const meta = {
    display_name: `Menor ${id.slice(0, 6)}`,
    minor_birth_date: birthDate,
    guardian_email: guardianEmail,
    terms_version: "teste",
  };
  await d.execute(sql`
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
    values (${id}::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            ${email ?? emailOf(id)}, ${JSON.stringify(meta)}::jsonb, '{}'::jsonb, now(), now())
  `);
  return id;
}

beforeAll(() => setFlag(true));
afterAll(async () => {
  await setFlag(false, 16);
  await close();
});

describe("chave e cadastro (D-045)", () => {
  it("a migração deixa a chave desligada por padrão e o cadastro de menor é recusado", async () => {
    await setFlag(false, 0);
    expect(await minorsSignupEnabled(db)).toBe(false);
    const guardian = await createAuthUser(db);
    await expect(createMinorUser(db, yearsAgo(14), emailOf(guardian))).rejects.toThrow();
    await setFlag(true);
    expect(await minorsSignupEnabled(db)).toBe(true);
  });

  it("menor nasce parado, com faixa calculada e consentimentos registrados", async () => {
    const guardian = await createAuthUser(db);
    const minor = await createMinorUser(db, yearsAgo(14), emailOf(guardian).toUpperCase());
    const [p] = await db.select().from(profiles).where(eq(profiles.id, minor));
    expect(p!.status).toBe("pending_guardian");
    const [m] = await db.select().from(minorAccounts).where(eq(minorAccounts.userId, minor));
    expect(m!.consentStatus).toBe("pending");
    expect(m!.guardianEmail).toBe(emailOf(guardian));
    const kinds = (await db.select().from(consents).where(eq(consents.userId, minor))).map((c) => c.kind).sort();
    expect(kinds).toEqual(["minor_birth_date_declaration", "privacy_policy", "terms_of_use"]);
    const actor = await loadActor(db, minor);
    expect(actor.ageBand).toBe("teen");
    expect(decide(actor, "forum.public.post").allowed).toBe(false);
  });

  it("banco recusa maior de 18, data futura, e-mail do responsável inválido ou igual ao próprio", async () => {
    const guardian = emailOf(await createAuthUser(db));
    await expect(createMinorUser(db, yearsAgo(18), guardian)).rejects.toThrow();
    await expect(createMinorUser(db, "2999-01-01", guardian)).rejects.toThrow();
    await expect(createMinorUser(db, yearsAgo(10), "nao-e-email")).rejects.toThrow();
    await expect(createMinorUser(db, yearsAgo(10), "igual@exemplo.test", "igual@exemplo.test")).rejects.toThrow();
  });

  it("idade mínima da chave vale no banco (padrão da migração: 16 anos)", async () => {
    await setFlag(true, 16);
    expect(await minorsSignupConfig(db)).toEqual({ enabled: true, minAge: 16 });
    const guardian = emailOf(await createAuthUser(db));
    await expect(createMinorUser(db, yearsAgo(15), guardian)).rejects.toThrow();
    const ok = await createMinorUser(db, yearsAgo(16), guardian);
    expect((await loadActor(db, ok)).status).toBe("pending_guardian");
    await setFlag(true, 0);
  });

  it("adulto continua entrando por declaração e sem data de nascimento", async () => {
    const adult = await createAuthUser(db);
    const actor = await loadActor(db, adult);
    expect(actor.status).toBe("active");
    expect(actor.ageBand).toBe("adult");
    expect(await db.select().from(minorAccounts).where(eq(minorAccounts.userId, adult))).toHaveLength(0);
  });
});

describe("aprovação do responsável (D-045)", () => {
  async function pendingMinor(age = 13) {
    const guardian = await createAuthUser(db);
    const minor = await createMinorUser(db, yearsAgo(age), emailOf(guardian));
    const { token } = await issueGuardianLink(db, await loadActor(db, minor));
    return { guardian, minor, token };
  }

  const approval = (token: string) => ({
    decision: "approve" as const,
    token,
    guardianName: "Maria Responsável",
    relationship: "mother" as const,
    birthDateConfirmed: "on" as const,
    declaration: "on" as const,
    consent: "on" as const,
  });

  it("só o próprio menor parado gera link; adulto não", async () => {
    const adult = await loadActor(db, await createAuthUser(db));
    await expect(issueGuardianLink(db, adult)).rejects.toThrow(/aguardando/);
  });

  it("o link guarda só o hash e o pedido abre com faixa e validade", async () => {
    const { minor, token } = await pendingMinor();
    const [m] = await db.select().from(minorAccounts).where(eq(minorAccounts.userId, minor));
    expect(m!.tokenHash).not.toBe(token);
    const req = await getConsentRequest(db, token);
    expect(req?.valid).toBe(true);
    expect(req?.ageBand).toBe("teen");
    expect(await getConsentRequest(db, "x".repeat(43))).toBeNull();
  });

  it("outro e-mail, o próprio menor ou outro menor não aprovam", async () => {
    const { minor, guardian, token } = await pendingMinor();
    const stranger = await createAuthUser(db);
    await expect(
      decideGuardianConsent(db, await loadActor(db, stranger), emailOf(stranger), approval(token)),
    ).rejects.toThrow(/e-mail/);
    await expect(
      decideGuardianConsent(db, await loadActor(db, minor), emailOf(guardian), approval(token)),
    ).rejects.toThrow();
    const otherMinor = await createMinorUser(db, yearsAgo(15), emailOf(stranger));
    await expect(
      decideGuardianConsent(db, await loadActor(db, otherMinor), emailOf(guardian), approval(token)),
    ).rejects.toThrow();
  });

  it("aprovação exige as declarações", async () => {
    const { guardian, token } = await pendingMinor();
    const g = await loadActor(db, guardian);
    await expect(
      decideGuardianConsent(db, g, emailOf(guardian), { ...approval(token), consent: undefined as never }),
    ).rejects.toThrow();
  });

  it("responsável aprova: conta ativa, vínculo, consentimento e auditoria; link não vale de novo", async () => {
    const { minor, guardian, token } = await pendingMinor(10);
    const g = await loadActor(db, guardian);
    expect(await decideGuardianConsent(db, g, emailOf(guardian).toUpperCase(), approval(token))).toBe("approved");
    const actor = await loadActor(db, minor);
    expect(actor.status).toBe("active");
    expect(actor.ageBand).toBe("child");
    const [m] = await db.select().from(minorAccounts).where(eq(minorAccounts.userId, minor));
    expect(m!.guardianUserId).toBe(guardian);
    expect(m!.tokenHash).toBeNull();
    const c = await db.select().from(consents).where(eq(consents.userId, minor));
    expect(c.some((r) => r.kind === "guardian_consent" && r.granted)).toBe(true);
    const audit = await db.select().from(auditLog).where(eq(auditLog.targetId, minor));
    expect(audit.some((a) => a.action === "minor.guardian_consent.approve" && a.sensitivity === "restricted")).toBe(
      true,
    );
    expect((await getConsentRequest(db, token))?.valid ?? false).toBe(false);
    await expect(decideGuardianConsent(db, g, emailOf(guardian), approval(token))).rejects.toThrow();

    // Modo leitor: lê os fóruns gerais, não escreve; não pede assinatura.
    expect(decide(actor, "forum.public.read").allowed).toBe(true);
    expect(decide(actor, "forum.public.post").allowed).toBe(false);
    expect(decide(actor, "supporter_link.request").allowed).toBe(false);

    const list = await listGuardianMinors(db, g);
    expect(list.map((r) => r.userId)).toContain(minor);
  });

  it("perfil de menor não fica visível (serviço e banco)", async () => {
    const { minor, guardian, token } = await pendingMinor(16);
    await decideGuardianConsent(db, await loadActor(db, guardian), emailOf(guardian), approval(token));
    const actor = await loadActor(db, minor);
    await expect(updateOwnProfile(db, actor, { displayName: "Apelido", profilePublic: true })).rejects.toThrow(
      /ocultos/,
    );
    await expect(db.update(profiles).set({ profilePublic: true }).where(eq(profiles.id, minor))).rejects.toThrow();
  });

  it("responsável recusa: conta segue parada; o menor pode gerar novo link", async () => {
    const { minor, guardian, token } = await pendingMinor();
    expect(
      await decideGuardianConsent(db, await loadActor(db, guardian), emailOf(guardian), { decision: "decline", token }),
    ).toBe("declined");
    const actor = await loadActor(db, minor);
    expect(actor.status).toBe("pending_guardian");
    const again = await issueGuardianLink(db, actor);
    expect((await getConsentRequest(db, again.token))?.valid).toBe(true);
  });

  it("responsável retira a aprovação: conta para na hora; outro adulto não retira", async () => {
    const { minor, guardian, token } = await pendingMinor();
    const g = await loadActor(db, guardian);
    await decideGuardianConsent(db, g, emailOf(guardian), approval(token));
    const stranger = await loadActor(db, await createAuthUser(db));
    await expect(revokeGuardianConsent(db, stranger, minor)).rejects.toThrow();
    await revokeGuardianConsent(db, g, minor);
    const actor = await loadActor(db, minor);
    expect(actor.status).toBe("pending_guardian");
    expect(decide(actor, "course.register").allowed).toBe(false);
    const [m] = await db.select().from(minorAccounts).where(eq(minorAccounts.userId, minor));
    expect(m!.consentStatus).toBe("revoked");
  });

  it("menor corrige o e-mail do responsável ao gerar novo link", async () => {
    const { minor } = await pendingMinor();
    const newGuardian = await createAuthUser(db);
    const r = await issueGuardianLink(db, await loadActor(db, minor), { guardianEmail: emailOf(newGuardian) });
    expect(r.guardianEmail).toBe(emailOf(newGuardian));
    await expect(
      issueGuardianLink(db, await loadActor(db, minor), { guardianEmail: emailOf(minor), ownEmail: emailOf(minor) }),
    ).rejects.toThrow();
  });
});
