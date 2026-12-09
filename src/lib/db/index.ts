import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { serverEnv } from "@/lib/env";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
/** Conexão ou transação: as funções de serviço aceitam as duas. */
export type Db = Database | Transaction;

export { schema };

const globalForDb = globalThis as unknown as { __centauriDb?: Database };

/**
 * Conexão do servidor com o PostgreSQL. Usa a conexão direta/pooler do Supabase
 * (variável DATABASE_URL). Esta conexão ignora a RLS: toda autorização passa pela
 * camada src/modules/permissions antes de chegar aqui.
 */
export function getDb(): Database {
  if (!globalForDb.__centauriDb) {
    const client = postgres(serverEnv().DATABASE_URL, {
      // O pooler do Supabase em modo transação não aceita prepared statements.
      prepare: false,
      max: 5,
    });
    globalForDb.__centauriDb = drizzle(client, { schema });
  }
  return globalForDb.__centauriDb;
}

/**
 * Conexão, ou null quando o banco ainda não está configurado (variáveis ausentes).
 * Só para páginas públicas que também têm conteúdo sem banco (início, calendário):
 * assim o site abre, com menos conteúdo, antes da configuração terminar.
 */
export function tryGetDb(): Database | null {
  try {
    return getDb();
  } catch {
    return null;
  }
}
