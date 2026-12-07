-- Fase 2 — Fundação: contas, organizações, papéis, consentimentos e auditoria.
--
-- Princípios (ver docs/DATABASE_ARCHITECTURE.md):
-- * A aplicação acessa o banco pelo servidor (conexão direta) e aplica as permissões
--   na camada src/modules/permissions. A Row Level Security (RLS) é defesa adicional:
--   todas as tabelas têm RLS ligada e, por padrão, nada é acessível pela API pública
--   do Supabase (chave publicável), exceto o próprio perfil do usuário logado.
-- * audit_log é somente inserção.
-- * Exclusão lógica (deleted_at) em organizações.

create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------

create type public.platform_role as enum ('moderator', 'centauri_admin', 'super_admin');

create type public.organization_type as enum (
  'school',            -- escola (instituição)
  'club',              -- clube científico (pode ser vinculado a uma escola)
  'independent_group', -- grupo independente
  'team',              -- equipe
  'study_group'        -- grupo de estudo
);

create type public.organization_role as enum (
  'institutional_admin', -- administrador institucional (escola)
  'club_coordinator',    -- coordenador de clube
  'group_admin',         -- administrador de grupo
  'teacher',             -- professor ou orientador
  'member'               -- participante
);

create type public.membership_status as enum ('invited', 'pending', 'active', 'removed');

create type public.account_status as enum ('active', 'blocked');

create type public.visibility as enum ('public', 'members', 'private');

-- ---------------------------------------------------------------------------
-- Funções utilitárias
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Contas
-- ---------------------------------------------------------------------------

-- Perfil público/básico de cada conta. id = auth.users.id.
-- Coleta mínima (LGPD): nome de exibição e município (código IBGE). Sem data de nascimento
-- enquanto as regras para menores não forem aprovadas: o cadastro exige a declaração de
-- maioridade (ver consents e handle_new_user).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 80),
  municipality_ibge char(7) check (municipality_ibge ~ '^[0-9]{7}$'),
  bio text check (char_length(bio) <= 500),
  status public.account_status not null default 'active',
  blocked_reason text,
  blocked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- Consentimentos e declarações com versão do documento aceito. Somente inserção:
-- revogar um consentimento é inserir um novo registro com granted = false.
create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('age_18_plus_declaration', 'terms_of_use', 'privacy_policy')),
  document_version text not null,
  granted boolean not null,
  created_at timestamptz not null default now()
);

create index consents_user_idx on public.consents (user_id, kind, created_at desc);

-- ---------------------------------------------------------------------------
-- Papéis globais
-- ---------------------------------------------------------------------------

create table public.platform_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.platform_role not null,
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- Regra do Documento Mestre: no máximo dois superadministradores.
create or replace function public.enforce_super_admin_limit()
returns trigger
language plpgsql
as $$
begin
  if new.role = 'super_admin' then
    perform pg_advisory_xact_lock(hashtext('platform_roles_super_admin'));
    if (select count(*) from public.platform_roles where role = 'super_admin') >= 2 then
      raise exception 'Limite de dois superadministradores atingido'
        using errcode = 'P0001', hint = 'super_admin_limit';
    end if;
  end if;
  return new;
end;
$$;

create trigger platform_roles_super_admin_limit
before insert on public.platform_roles
for each row execute function public.enforce_super_admin_limit();

-- ---------------------------------------------------------------------------
-- Organizações (escolas, clubes, grupos independentes, equipes, grupos de estudo)
-- ---------------------------------------------------------------------------

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  type public.organization_type not null,
  parent_id uuid references public.organizations (id) on delete restrict,
  slug citext not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 80),
  name text not null check (char_length(name) between 2 and 160),
  description text check (char_length(description) <= 5000),
  municipality_ibge char(7) check (municipality_ibge ~ '^[0-9]{7}$'),
  visibility public.visibility not null default 'public',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint organizations_no_self_parent check (parent_id is null or parent_id <> id),
  -- Por enquanto só clubes, equipes e grupos de estudo podem ter organização-mãe,
  -- e escolas e grupos independentes ficam no topo.
  constraint organizations_parent_by_type check (
    (type in ('school', 'independent_group') and parent_id is null)
    or type in ('club', 'team', 'study_group')
  )
);

create index organizations_parent_idx on public.organizations (parent_id);
create index organizations_type_idx on public.organizations (type) where deleted_at is null;

create trigger organizations_set_updated_at
before update on public.organizations
for each row execute function public.set_updated_at();

-- Impede ciclos e hierarquias profundas (no máximo 3 níveis).
create or replace function public.enforce_organization_hierarchy()
returns trigger
language plpgsql
as $$
declare
  depth int;
  has_cycle boolean;
begin
  if new.parent_id is null then
    return new;
  end if;
  with recursive chain (id, parent_id, level) as (
    select o.id, o.parent_id, 1 from public.organizations o where o.id = new.parent_id
    union all
    select o.id, o.parent_id, c.level + 1
    from public.organizations o
    join chain c on o.id = c.parent_id
    where c.level < 10
  )
  select max(level), coalesce(bool_or(id = new.id), false) into depth, has_cycle from chain;
  if has_cycle then
    raise exception 'Hierarquia de organizações com ciclo' using errcode = 'P0001';
  end if;
  if depth >= 3 then
    raise exception 'Hierarquia de organizações profunda demais' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger organizations_hierarchy
before insert or update of parent_id on public.organizations
for each row execute function public.enforce_organization_hierarchy();

-- Participação de usuários em organizações, com papel por organização.
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.organization_role not null default 'member',
  status public.membership_status not null default 'pending',
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id, role)
);

create index memberships_user_idx on public.memberships (user_id) where status = 'active';

create trigger memberships_set_updated_at
before update on public.memberships
for each row execute function public.set_updated_at();

-- Convites por e-mail. Guardamos só o hash do token.
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email citext not null,
  role public.organization_role not null default 'member',
  token_hash text not null unique,
  invited_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index invitations_org_idx on public.invitations (organization_id);

-- ---------------------------------------------------------------------------
-- Auditoria (somente inserção)
-- ---------------------------------------------------------------------------

create table public.audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid references auth.users (id) on delete set null,
  action text not null check (char_length(action) between 3 and 120),
  target_type text,
  target_id text,
  organization_id uuid references public.organizations (id) on delete set null,
  -- Detalhes mínimos para reconstruir o que aconteceu. Nunca guardar senhas, tokens
  -- ou dados pessoais além do necessário.
  details jsonb not null default '{}'::jsonb,
  -- 'partial' = visível para administradores Centauri; 'restricted' = só superadministradores.
  sensitivity text not null default 'partial' check (sensitivity in ('partial', 'restricted'))
);

create index audit_log_occurred_idx on public.audit_log (occurred_at desc);
create index audit_log_actor_idx on public.audit_log (actor_id, occurred_at desc);

create or replace function public.audit_log_is_append_only()
returns trigger
language plpgsql
as $$
begin
  -- Exceção única: exclusões em cascata zeram actor_id ou organization_id
  -- (on delete set null), para cumprir pedidos de exclusão sem apagar o histórico.
  if tg_op = 'UPDATE'
     and (new.actor_id is null or new.actor_id = old.actor_id)
     and (new.organization_id is null or new.organization_id = old.organization_id)
     and (to_jsonb(new) - 'actor_id' - 'organization_id')
         = (to_jsonb(old) - 'actor_id' - 'organization_id') then
    return new;
  end if;
  raise exception 'audit_log é somente inserção' using errcode = 'P0001';
end;
$$;

create trigger audit_log_no_update
before update or delete on public.audit_log
for each row execute function public.audit_log_is_append_only();

create trigger audit_log_no_truncate
before truncate on public.audit_log
for each statement execute function public.audit_log_is_append_only();

-- ---------------------------------------------------------------------------
-- Criação de perfil no cadastro
-- ---------------------------------------------------------------------------

-- Executa quando o Supabase Auth cria um usuário. Exige a declaração de maioridade
-- (beta só com maiores de 18 até as regras para menores serem aprovadas) e registra
-- os consentimentos. Como roda no banco, vale mesmo para cadastros feitos direto pela
-- API do Supabase, sem passar pela aplicação.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  name text := btrim(coalesce(meta ->> 'display_name', ''));
  terms_version text := coalesce(meta ->> 'terms_version', '');
begin
  if coalesce(meta ->> 'age_18_plus_declaration', 'false') <> 'true' then
    raise exception 'Cadastro exige declaração de maioridade' using errcode = 'P0001';
  end if;
  if char_length(name) < 2 then
    raise exception 'Cadastro exige nome de exibição' using errcode = 'P0001';
  end if;
  if terms_version = '' then
    raise exception 'Cadastro exige aceite dos termos' using errcode = 'P0001';
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, left(name, 80));

  insert into public.consents (user_id, kind, document_version, granted)
  values
    (new.id, 'age_18_plus_declaration', terms_version, true),
    (new.id, 'terms_of_use', terms_version, true),
    (new.id, 'privacy_policy', terms_version, true);

  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security (defesa adicional)
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.consents enable row level security;
alter table public.platform_roles enable row level security;
alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.audit_log enable row level security;

-- A API pública (anon/authenticated) não escreve em nenhuma tabela: toda escrita passa
-- pelo servidor da aplicação, que aplica a camada de permissões.
revoke all on public.profiles, public.consents, public.platform_roles, public.organizations,
  public.memberships, public.invitations, public.audit_log from anon, authenticated;

-- Leitura mínima pela API pública:
grant select on public.profiles to authenticated;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

grant select on public.organizations to anon, authenticated;
create policy organizations_select_public on public.organizations
  for select to anon, authenticated
  using (visibility = 'public' and deleted_at is null);

-- Funções de gatilho não devem ser chamadas pela API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
