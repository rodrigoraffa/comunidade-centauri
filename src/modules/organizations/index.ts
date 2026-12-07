import { sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import type { OrganizationRef, OrganizationType } from "@/modules/permissions";

/**
 * Ancestrais (mãe, avó...) de cada organização pedida. A hierarquia tem no máximo
 * 3 níveis (garantido por gatilho no banco).
 */
export async function loadAncestors(db: Db, organizationIds: readonly string[]): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (organizationIds.length === 0) return result;
  const ids = sql.join(
    organizationIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const rows = await db.execute<{ origin: string; ancestor: string; depth: number }>(sql`
    with recursive chain (origin, id, parent_id, depth) as (
      select o.id, o.id, o.parent_id, 0 from public.organizations o where o.id in (${ids})
      union all
      select c.origin, p.id, p.parent_id, c.depth + 1
      from chain c join public.organizations p on p.id = c.parent_id
      where c.depth < 10
    )
    select origin, id as ancestor, depth from chain where depth > 0 order by origin, depth
  `);
  for (const id of organizationIds) result.set(id, []);
  for (const row of rows) result.get(row.origin)?.push(row.ancestor);
  return result;
}

/** Referência de organização usada pela camada de permissões. */
export async function loadOrganizationRef(db: Db, organizationId: string): Promise<OrganizationRef | null> {
  const rows = await db.execute<{ id: string; type: OrganizationType }>(sql`
    select id, type from public.organizations where id = ${organizationId}::uuid and deleted_at is null
  `);
  const row = rows[0];
  if (!row) return null;
  const ancestors = await loadAncestors(db, [row.id]);
  // Filiações chegam na Fase 5; até lá nenhuma organização tem filiação ativa.
  return { id: row.id, type: row.type, ancestorIds: ancestors.get(row.id) ?? [], hasActiveAffiliation: false };
}
