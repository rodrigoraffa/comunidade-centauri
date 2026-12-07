import { createHmac } from "node:crypto";
import postgres from "postgres";

export const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
export const DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

/** Busca o último e-mail enviado ao destinatário (Mailpit do Supabase local) e devolve o primeiro link. */
export async function latestEmailLink(to: string, subjectIncludes?: string, timeoutMs = 15_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const body = (await res.json()) as { messages: { ID: string; Subject: string }[] };
    const msg = body.messages.find((m) => !subjectIncludes || m.Subject.includes(subjectIncludes));
    if (msg) {
      const full = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${msg.ID}`)).json()) as {
        HTML: string;
        Text: string;
      };
      const match = (full.HTML || full.Text).match(/href="([^"]+)"/) ?? full.Text.match(/(https?:\/\/\S+)/);
      if (match?.[1]) return match[1].replace(/&amp;/g, "&");
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Nenhum e-mail para ${to}`);
}

/** Código TOTP (RFC 6238) a partir da chave base32. */
export function totp(secretBase32: string, now = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secretBase32.replace(/=+$/, "").toUpperCase()) {
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  }
  const bytes = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)));
  const hmac = createHmac("sha1", bytes).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0xf;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}

export async function sql<T extends Record<string, unknown>[]>(query: string, params: (string | number)[] = []) {
  const client = postgres(DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    return (await client.unsafe(query, params)) as unknown as T;
  } finally {
    await client.end();
  }
}

/** Chave secreta do Supabase local (só para testes; nunca de produção). */
function localSecretKey(): string {
  if (process.env.SUPABASE_SECRET_KEY) return process.env.SUPABASE_SECRET_KEY;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { execSync } = require("node:child_process") as typeof import("node:child_process");
  const out = execSync("npx supabase status -o env", { encoding: "utf8" });
  const match = out.match(/^SECRET_KEY="?([^"\n]+)"?/m);
  if (!match?.[1]) throw new Error("SECRET_KEY do Supabase local não encontrada.");
  return match[1];
}

/** Cria usuário já confirmado pela API administrativa do Supabase local. */
export async function createConfirmedUser(email: string, password: string, displayName: string): Promise<string> {
  const apiUrl = process.env.SUPABASE_API_URL ?? "http://127.0.0.1:54321";
  const key = localSecretKey();
  const res = await fetch(`${apiUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: displayName, age_18_plus_declaration: true, terms_version: "teste" },
    }),
  });
  if (!res.ok) throw new Error(`Falha ao criar usuário: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { id: string }).id;
}
