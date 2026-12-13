/**
 * Row Level Security: a API pública do Supabase (papéis anon e authenticated)
 * não pode escrever em nada e só lê o próprio perfil e organizações públicas.
 * Simulamos as requisições da API trocando de papel dentro de uma transação.
 */
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import type { Database } from "@/lib/db";
import { createAuthUser, createOrganization, createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

class Rollback extends Error {}

/** Executa como o papel da API, com o usuário do JWT, e desfaz tudo no fim. */
async function asApiRole<T>(role: "anon" | "authenticated", userId: string | null, fn: (tx: Database) => Promise<T>) {
  let result: T | undefined;
  let failure: unknown;
  try {
    await db.transaction(async (tx) => {
      const claims = JSON.stringify(userId ? { sub: userId, role } : { role });
      await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
      await tx.execute(sql.raw(`set local role ${role}`));
      try {
        result = await fn(tx as unknown as Database);
      } catch (e) {
        failure = e;
      }
      throw new Rollback();
    });
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
  if (failure) throw failure;
  return result as T;
}

const TABLES = [
  "profiles",
  "consents",
  "platform_roles",
  "organizations",
  "memberships",
  "instagram_link_requests",
  "invitations",
  "audit_log",
  "forum_categories",
  "forums",
  "forum_access_list",
  "topics",
  "posts",
  "reports",
  "moderation_actions",
  "notifications",
  "material_categories",
  "materials",
  "material_files",
  "content_items",
  "resource_categories",
  "digital_resources",
  "content_import_runs",
  "calendar_events",
  "plans",
  "affiliation_history",
  "affiliations",
  "payments",
  "payment_events",
  "tickets",
  "ticket_messages",
  "ticket_attachments",
  "wizard_sessions",
  "offerings",
  "offering_sessions",
  "registrations",
  "attendance",
  "certificates",
  "seal_criteria_versions",
  "seal_criteria",
  "seal_evaluators",
  "seal_applications",
  "seal_evidence",
  "seal_attachments",
  "seal_reviews",
  "seal_awards",
  "seal_history",
  "organization_scores",
  "organization_score_history",
  "sign_in_failures",
  "site_settings",
  "site_faqs",
  "organization_requests",
  "organization_request_files",
  "organization_request_history",
  "platform_flags",
  "minor_accounts",
  "asteroid_settings",
  "asteroid_campaigns",
  "asteroid_campaign_milestones",
  "asteroid_teams",
  "asteroid_participants",
  "asteroid_detections",
  "asteroid_detection_credits",
  "asteroid_training_videos",
  "asteroid_video_progress",
  "asteroid_platforms",
  "asteroid_resource_categories",
  "asteroid_resources",
  "asteroid_resource_progress",
  "asteroid_xp_rules",
  "asteroid_activities",
  "asteroid_xp_transactions",
  "asteroid_achievements",
  "asteroid_user_achievements",
  "asteroid_member_prefs",
  "asteroid_certificate_templates",
  "asteroid_certificates",
];

describe("RLS e privilégios da API pública", () => {
  it("todas as tabelas públicas têm RLS ligada", async () => {
    const rows = await db.execute<{ relname: string; relrowsecurity: boolean }>(sql`
      select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
    `);
    const off = rows.filter((r) => !r.relrowsecurity).map((r) => r.relname);
    expect(off).toEqual([]);
    expect(rows.map((r) => r.relname).sort()).toEqual([...TABLES].sort());
  });

  it("todas as funções do esquema público têm search_path fixo (D-038)", async () => {
    const rows = await db.execute<{ proname: string }>(sql`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      left join pg_depend d on d.objid = p.oid and d.deptype = 'e'
      where n.nspname = 'public' and d.objid is null
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
    `);
    expect(rows.map((r) => r.proname)).toEqual([]);
  });

  it("visitante (anon) não lê perfis, papéis, participações, convites nem auditoria", async () => {
    await createAuthUser(db);
    for (const table of TABLES.filter((t) => t !== "organizations")) {
      await expect(
        asApiRole("anon", null, (tx) => tx.execute(sql.raw(`select * from public.${table} limit 1`))),
      ).rejects.toThrow();
    }
  });

  it("visitante vê só organizações públicas e não excluídas", async () => {
    const pub = await createOrganization(db, { type: "independent_group" });
    const priv = await createOrganization(db, { type: "independent_group" });
    await db.execute(sql`update public.organizations set visibility = 'private' where id = ${priv}::uuid`);
    const rows = await asApiRole("anon", null, (tx) =>
      tx.execute<{ id: string }>(sql`select id from public.organizations where id in (${pub}::uuid, ${priv}::uuid)`),
    );
    expect(rows.map((r) => r.id)).toEqual([pub]);
  });

  it("usuário logado lê só o próprio perfil", async () => {
    const me = await createAuthUser(db);
    const other = await createAuthUser(db);
    const rows = await asApiRole("authenticated", me, (tx) =>
      tx.execute<{ id: string }>(sql`select id from public.profiles where id in (${me}::uuid, ${other}::uuid)`),
    );
    expect(rows.map((r) => r.id)).toEqual([me]);
  });

  it("usuário logado não altera o próprio perfil pela API nem se dá papel global", async () => {
    const me = await createAuthUser(db);
    await expect(
      asApiRole("authenticated", me, (tx) =>
        tx.execute(sql`update public.profiles set status = 'active' where id = ${me}::uuid`),
      ),
    ).rejects.toThrow();
    await expect(
      asApiRole("authenticated", me, (tx) =>
        tx.execute(sql`insert into public.platform_roles (user_id, role) values (${me}::uuid, 'super_admin')`),
      ),
    ).rejects.toThrow();
    await expect(
      asApiRole("authenticated", me, (tx) => tx.execute(sql`insert into public.audit_log (action) values ('forjado')`)),
    ).rejects.toThrow();
  });
});
