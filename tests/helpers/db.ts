import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { Database } from "@/lib/db";

/**
 * Banco de teste: o PostgreSQL do Supabase local (`npx supabase start` ou
 * `npx supabase db start`). Por segurança, só aceita endereços locais.
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const host = new URL(TEST_DATABASE_URL).hostname;
if (!["127.0.0.1", "localhost", "::1", "db", "postgres"].includes(host)) {
  throw new Error(`Testes de integração só rodam em banco local (recebido: ${host}).`);
}

export function createTestDb() {
  const client = postgres(TEST_DATABASE_URL, { max: 3, onnotice: () => {} });
  const db = drizzle(client, { schema }) as unknown as Database;
  return { db, client, close: () => client.end() };
}

export interface NewUserOptions {
  displayName?: string;
  ageDeclaration?: boolean;
  termsVersion?: string | null;
}

/** Cria um usuário em auth.users, como o Supabase Auth faria no cadastro. */
export async function createAuthUser(db: Database, opts: NewUserOptions = {}): Promise<string> {
  const id = randomUUID();
  const meta: Record<string, unknown> = {
    display_name: opts.displayName ?? `Pessoa ${id.slice(0, 6)}`,
    age_18_plus_declaration: opts.ageDeclaration === false ? false : true,
  };
  if (opts.termsVersion !== null) meta.terms_version = opts.termsVersion ?? "teste";
  await db.execute(sql`
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
    values (${id}::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            ${`teste-${id}@exemplo.test`}, ${JSON.stringify(meta)}::jsonb, '{}'::jsonb, now(), now())
  `);
  return id;
}

export async function deleteAuthUser(db: Database, id: string) {
  await db.execute(sql`delete from auth.users where id = ${id}::uuid`);
}

export async function createOrganization(
  db: Database,
  values: { type: (typeof schema.organizationTypeEnum.enumValues)[number]; parentId?: string | null; name?: string },
): Promise<string> {
  const id = randomUUID();
  await db.insert(schema.organizations).values({
    id,
    type: values.type,
    parentId: values.parentId ?? null,
    name: values.name ?? `Organização ${id.slice(0, 6)}`,
    slug: `org-${id.slice(0, 8)}`,
  });
  return id;
}
