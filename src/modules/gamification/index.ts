/**
 * Categorias gamificadas dos clubes (D-037).
 *
 * Todo dia a rotina agendada recalcula os pontos dos últimos 12 meses de cada
 * clube, grupo, equipe, grupo de estudo e do Superclube ativos (escolas não têm
 * categoria própria) e grava a situação atual e o histórico. Só contam
 * atividades de membros ativos que não estão bloqueados nem suspensos.
 */
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { organizationScoreHistory, organizationScores } from "@/lib/db/schema";
import { categoryFor, nextCategory, scoreFromCounts, type ActivityCounts, type CategoryName } from "./scoring";

export { CATEGORIES, RULES, SEAL_POINTS, categoryFor, nextCategory, scoreFromCounts } from "./scoring";
export type { ActivityCounts, Breakdown, CategoryName } from "./scoring";

interface CountRow extends Record<string, unknown> {
  id: string;
  members: number;
  forum_posts: number;
  library_materials: number;
  maker_projects: number;
  certificates: number;
  wizard_plans: number;
  hidden_content: number;
  affiliation_active: boolean;
  seal_level: string | null;
}

/** Contagens dos últimos 12 meses por organização elegível (todas, ou só as pedidas). */
export async function countActivity(
  db: Db,
  now = new Date(),
  organizationIds?: readonly string[],
): Promise<Map<string, ActivityCounts>> {
  const nowIso = now.toISOString();
  const only =
    organizationIds === undefined
      ? sql`true`
      : organizationIds.length === 0
        ? sql`false`
        : sql`o.id in (${sql.join(
            organizationIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          )})`;
  const rows = await db.execute<CountRow>(sql`
    with params as (select ${nowIso}::timestamptz as now, ${nowIso}::timestamptz - interval '12 months' as since),
    orgs as (
      select o.id, o.parent_id from public.organizations o
      where o.status = 'active' and o.deleted_at is null and o.type <> 'school' and ${only}
    ),
    mem as (
      select m.organization_id, m.user_id
      from public.memberships m
      join orgs on orgs.id = m.organization_id
      join public.profiles p on p.id = m.user_id
      cross join params
      where m.status = 'active' and p.status = 'active'
        and (p.posting_suspended_until is null or p.posting_suspended_until <= params.now)
    ),
    forum as (
      select mem.organization_id,
             count(*) filter (where x.hidden_at is null and x.deleted_at is null)::int as visible,
             count(*) filter (where x.hidden_at is not null)::int as hidden
      from (
        select author_id, created_at, hidden_at, deleted_at from public.topics
        union all
        select author_id, created_at, hidden_at, deleted_at from public.posts
      ) x
      join mem on mem.user_id = x.author_id
      cross join params
      where x.created_at >= params.since
      group by mem.organization_id
    ),
    mats as (
      select mem.organization_id,
             count(*) filter (where mt.kind = 'library')::int as library,
             count(*) filter (where mt.kind = 'maker')::int as maker
      from public.materials mt
      join mem on mem.user_id = mt.submitted_by
      cross join params
      where mt.status = 'published' and mt.published_at >= params.since
      group by mem.organization_id
    ),
    certs as (
      select mem.organization_id, count(*)::int as n
      from public.certificates c
      join public.registrations r on r.id = c.registration_id
      join mem on mem.user_id = r.user_id
      cross join params
      where c.revoked_at is null and c.issued_at >= params.since
      group by mem.organization_id
    ),
    plans as (
      select mem.organization_id, count(*)::int as n
      from public.wizard_sessions w
      join mem on mem.user_id = w.user_id
      cross join params
      where w.created_at >= params.since
      group by mem.organization_id
    )
    select o.id,
      (select count(*)::int from mem where mem.organization_id = o.id) as members,
      coalesce(forum.visible, 0) as forum_posts,
      coalesce(mats.library, 0) as library_materials,
      coalesce(mats.maker, 0) as maker_projects,
      coalesce(certs.n, 0) as certificates,
      coalesce(plans.n, 0) as wizard_plans,
      coalesce(forum.hidden, 0) as hidden_content,
      exists (
        select 1 from public.affiliations a cross join params
        where a.holder_organization_id = o.id and a.status = 'active'
          and a.starts_at <= params.now and a.ends_at > params.now
      ) as affiliation_active,
      (
        select s.level from public.seal_awards s cross join params
        where s.school_id in (o.id, o.parent_id) and s.status = 'active' and s.valid_until > params.now
        order by s.awarded_at desc limit 1
      ) as seal_level
    from orgs o
    left join forum on forum.organization_id = o.id
    left join mats on mats.organization_id = o.id
    left join certs on certs.organization_id = o.id
    left join plans on plans.organization_id = o.id
  `);
  const result = new Map<string, ActivityCounts>();
  for (const r of rows) {
    result.set(r.id, {
      members: Number(r.members),
      forumPosts: Number(r.forum_posts),
      libraryMaterials: Number(r.library_materials),
      makerProjects: Number(r.maker_projects),
      certificates: Number(r.certificates),
      wizardPlans: Number(r.wizard_plans),
      hiddenContent: Number(r.hidden_content),
      affiliationActive: Boolean(r.affiliation_active),
      sealLevel: r.seal_level ?? null,
    });
  }
  return result;
}

/** Rotina diária: recalcula e grava a categoria de todas as organizações elegíveis. */
export async function recomputeOrganizationScores(db: Db, now = new Date()): Promise<{ organizations: number }> {
  const counts = await countActivity(db, now);
  await db.transaction(async (tx) => {
    for (const [organizationId, c] of counts) {
      const { points, breakdown } = scoreFromCounts(c);
      const category = categoryFor(points);
      const row = { organizationId, points, category, breakdown, computedAt: now };
      await tx
        .insert(organizationScores)
        .values(row)
        .onConflictDoUpdate({
          target: organizationScores.organizationId,
          set: { points, category, breakdown, computedAt: now },
        });
      await tx.insert(organizationScoreHistory).values(row);
    }
  });
  return { organizations: counts.size };
}

export interface OrganizationCategory {
  category: CategoryName;
  points: number;
  next: { name: CategoryName; missing: number } | null;
  computedAt: Date | null;
}

/**
 * Categoria de uma organização: a gravada pela rotina diária ou, se ainda não
 * houver, calculada na hora (sem gravar). Escolas e organizações inativas: null.
 */
export async function getOrganizationCategory(
  db: Db,
  organizationId: string,
  now = new Date(),
): Promise<OrganizationCategory | null> {
  const [stored] = await db
    .select()
    .from(organizationScores)
    .where(eq(organizationScores.organizationId, organizationId))
    .limit(1);
  const counts = await countActivity(db, now, [organizationId]);
  const live = counts.get(organizationId);
  if (!live) return null;
  if (stored) {
    return {
      category: stored.category as CategoryName,
      points: stored.points,
      next: nextCategory(stored.points),
      computedAt: stored.computedAt,
    };
  }
  const { points } = scoreFromCounts(live);
  return { category: categoryFor(points), points, next: nextCategory(points), computedAt: null };
}
