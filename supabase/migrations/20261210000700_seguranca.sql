-- Reforços de segurança após a revisão de 10/12/2026 (D-038).
--
-- 1) search_path fixo nas funções de gatilho. O Supabase (Security Advisor)
--    avisa que funções sem search_path definido podem ser enganadas por objetos
--    com o mesmo nome criados em outro esquema. Todas já usam nomes completos
--    (public.tabela); fixar o caminho fecha a brecha de vez.
alter function public.set_updated_at() set search_path = public, pg_temp;
alter function public.enforce_super_admin_limit() set search_path = public, pg_temp;
alter function public.enforce_organization_hierarchy() set search_path = public, pg_temp;
alter function public.audit_log_is_append_only() set search_path = public, pg_temp;
alter function public.plans_freeze_approved() set search_path = public, pg_temp;
alter function public.offerings_freeze_price() set search_path = public, pg_temp;
alter function public.seal_versions_freeze() set search_path = public, pg_temp;
alter function public.seal_criteria_freeze() set search_path = public, pg_temp;
alter function public.seal_history_append_only() set search_path = public, pg_temp;
alter function public.organization_score_history_no_update() set search_path = public, pg_temp;

-- 2) Limite de tentativas de login erradas. O servidor da aplicação fala com o
--    Supabase Auth de um único endereço, então o limite por IP do Supabase vale
--    para todos os usuários juntos e não segura quem tenta adivinhar a senha de
--    uma conta. Guardamos só um resumo (hash) do e-mail ou do IP, nunca o valor.
create table public.sign_in_failures (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('email', 'ip')),
  key_hash text not null check (char_length(key_hash) = 64),
  attempted_at timestamptz not null default now()
);
create index sign_in_failures_lookup_idx on public.sign_in_failures (kind, key_hash, attempted_at desc);
create index sign_in_failures_attempted_idx on public.sign_in_failures (attempted_at);

alter table public.sign_in_failures enable row level security;
revoke all on public.sign_in_failures from anon, authenticated;
