/** Limite de tentativas de login erradas (D-038). */
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { signInFailures } from "@/lib/db/schema";
import {
  clearSignInFailures,
  isSignInBlocked,
  purgeSignInFailures,
  recordSignInFailure,
  SIGN_IN_LIMITS,
  SIGN_IN_WINDOW_MS,
  signInKeyHash,
} from "@/modules/accounts";
import { createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

const unique = () => `limite-${Date.now()}-${Math.random().toString(36).slice(2)}@exemplo.org`;

describe("limite de tentativas de login", () => {
  it("bloqueia o e-mail depois de 5 erros em 15 minutos e libera depois da janela", async () => {
    const email = unique();
    const now = new Date();
    for (let i = 0; i < SIGN_IN_LIMITS.email - 1; i++) await recordSignInFailure(db, { email }, now);
    expect(await isSignInBlocked(db, { email }, now)).toBe(false);
    await recordSignInFailure(db, { email }, now);
    expect(await isSignInBlocked(db, { email }, now)).toBe(true);
    // Maiúsculas e espaços contam como o mesmo e-mail.
    expect(await isSignInBlocked(db, { email: `  ${email.toUpperCase()} ` }, now)).toBe(true);
    const later = new Date(now.getTime() + SIGN_IN_WINDOW_MS + 1000);
    expect(await isSignInBlocked(db, { email }, later)).toBe(false);
  });

  it("bloqueia o IP depois de 20 erros, mesmo trocando de e-mail", async () => {
    const ip = `203.0.113.${Date.now()}`;
    const now = new Date();
    for (let i = 0; i < SIGN_IN_LIMITS.ip; i++) await recordSignInFailure(db, { email: unique(), ip }, now);
    expect(await isSignInBlocked(db, { email: unique(), ip }, now)).toBe(true);
    expect(await isSignInBlocked(db, { email: unique(), ip: `198.51.100.${Date.now()}` }, now)).toBe(false);
  });

  it("login certo zera os erros do e-mail e só o hash fica guardado", async () => {
    const email = unique();
    for (let i = 0; i < SIGN_IN_LIMITS.email; i++) await recordSignInFailure(db, { email });
    const rows = await db
      .select()
      .from(signInFailures)
      .where(eq(signInFailures.keyHash, signInKeyHash("email", email)));
    expect(rows).toHaveLength(SIGN_IN_LIMITS.email);
    expect(JSON.stringify(rows)).not.toContain(email);
    await clearSignInFailures(db, email);
    expect(await isSignInBlocked(db, { email })).toBe(false);
  });

  it("a rotina diária apaga registros com mais de 1 dia", async () => {
    const email = unique();
    await recordSignInFailure(db, { email }, new Date(Date.now() - 2 * 86_400_000));
    expect(await purgeSignInFailures(db)).toBeGreaterThanOrEqual(1);
    const rows = await db
      .select()
      .from(signInFailures)
      .where(eq(signInFailures.keyHash, signInKeyHash("email", email)));
    expect(rows).toHaveLength(0);
  });
});
