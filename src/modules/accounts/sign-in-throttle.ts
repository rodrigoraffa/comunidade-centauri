import { createHash } from "node:crypto";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { signInFailures } from "@/lib/db/schema";

/**
 * Limite de tentativas de login erradas (D-038).
 *
 * Todo login passa pelo servidor da aplicação, então o limite por IP do
 * Supabase Auth enxerga um único endereço (o da Vercel) e não segura quem tenta
 * adivinhar a senha de uma conta. Aqui contamos os erros por e-mail e por IP de
 * quem acessa, numa janela de 15 minutos. Só o hash do valor é guardado.
 */
export const SIGN_IN_WINDOW_MS = 15 * 60_000;
export const SIGN_IN_LIMITS = { email: 5, ip: 20 } as const;

type Kind = keyof typeof SIGN_IN_LIMITS;

export interface SignInKeys {
  email: string;
  ip?: string | null;
}

export function signInKeyHash(kind: Kind, value: string): string {
  return createHash("sha256").update(`${kind}:${value.trim().toLowerCase()}`).digest("hex");
}

function keysOf(input: SignInKeys): { kind: Kind; keyHash: string }[] {
  const keys: { kind: Kind; keyHash: string }[] = [{ kind: "email", keyHash: signInKeyHash("email", input.email) }];
  if (input.ip) keys.push({ kind: "ip", keyHash: signInKeyHash("ip", input.ip) });
  return keys;
}

/** true quando o e-mail ou o IP já errou a senha vezes demais na janela. */
export async function isSignInBlocked(db: Db, input: SignInKeys, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - SIGN_IN_WINDOW_MS);
  for (const { kind, keyHash } of keysOf(input)) {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(signInFailures)
      .where(
        and(eq(signInFailures.kind, kind), eq(signInFailures.keyHash, keyHash), gte(signInFailures.attemptedAt, since)),
      );
    if ((row?.n ?? 0) >= SIGN_IN_LIMITS[kind]) return true;
  }
  return false;
}

export async function recordSignInFailure(db: Db, input: SignInKeys, now = new Date()): Promise<void> {
  await db.insert(signInFailures).values(keysOf(input).map((k) => ({ ...k, attemptedAt: now })));
}

/** Login certo zera os erros daquele e-mail (os do IP continuam contando). */
export async function clearSignInFailures(db: Db, email: string): Promise<void> {
  await db
    .delete(signInFailures)
    .where(and(eq(signInFailures.kind, "email"), eq(signInFailures.keyHash, signInKeyHash("email", email))));
}

/** Rotina diária: apaga registros com mais de 1 dia. */
export async function purgeSignInFailures(db: Db, now = new Date()): Promise<number> {
  const rows = await db
    .delete(signInFailures)
    .where(lt(signInFailures.attemptedAt, new Date(now.getTime() - 86_400_000)))
    .returning({ id: signInFailures.id });
  return rows.length;
}

/** IP de quem acessa, como a Vercel informa (primeiro item de x-forwarded-for). */
export function clientIp(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  return first || headers.get("x-real-ip") || null;
}
