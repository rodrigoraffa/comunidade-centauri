-- Fase 3 — Núcleo da comunidade: organizações com aprovação de escolas, fóruns,
-- tópicos, respostas, denúncias, moderação e notificações internas.
-- Regras de moderação: Política de moderação aprovada em 07/12/2026 (D-014).

-- ---------------------------------------------------------------------------
-- Organizações: situação e código INEP
-- ---------------------------------------------------------------------------

create type public.organization_status as enum ('pending', 'active', 'rejected');

alter table public.organizations
  add column status public.organization_status not null default 'active',
  add column inep_code char(8) check (inep_code ~ '^[0-9]{8}$'),
  add column area text check (char_length(area) <= 120),
  add column review_note text check (char_length(review_note) <= 1000),
  add column reviewed_by uuid references auth.users (id) on delete set null,
  add column reviewed_at timestamptz;

create unique index organizations_inep_unique on public.organizations (inep_code)
  where inep_code is not null and status <> 'rejected' and deleted_at is null;

-- Uma pessoa só tem uma participação por organização (o papel muda na mesma linha).
alter table public.memberships drop constraint memberships_organization_id_user_id_role_key;
alter table public.memberships add constraint memberships_org_user_unique unique (organization_id, user_id);

-- ---------------------------------------------------------------------------
-- Perfil: suspensão de publicação (política de moderação, nível 3)
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column posting_suspended_until timestamptz,
  add column profile_public boolean not null default false;

-- ---------------------------------------------------------------------------
-- Fóruns
-- ---------------------------------------------------------------------------

create table public.forum_categories (
  id uuid primary key default gen_random_uuid(),
  slug citext not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 2 and 80),
  position int not null default 0,
  created_at timestamptz not null default now()
);

create type public.forum_access as enum ('organization', 'selected');

-- Fórum público: organization_id nulo, criado pela administração.
-- Fórum privado: pertence a uma organização; access = 'organization' (todos os
-- participantes ativos) ou 'selected' (só quem está em forum_access_list).
create table public.forums (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  category_id uuid references public.forum_categories (id) on delete set null,
  name text not null check (char_length(name) between 2 and 120),
  description text check (char_length(description) <= 1000),
  access public.forum_access not null default 'organization',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create index forums_org_idx on public.forums (organization_id);

create table public.forum_access_list (
  forum_id uuid not null references public.forums (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  added_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (forum_id, user_id)
);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  forum_id uuid not null references public.forums (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  title text not null check (char_length(title) between 3 and 160),
  created_at timestamptz not null default now(),
  last_post_at timestamptz not null default now(),
  locked_at timestamptz,
  hidden_at timestamptz,
  hidden_reason text,
  deleted_at timestamptz
);

create index topics_forum_idx on public.topics (forum_id, last_post_at desc);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.topics (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 10000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  hidden_at timestamptz,
  hidden_reason text,
  deleted_at timestamptz
);

create index posts_topic_idx on public.posts (topic_id, created_at);
create index posts_author_idx on public.posts (author_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Denúncias e moderação
-- ---------------------------------------------------------------------------

create type public.report_target as enum ('post', 'topic', 'organization');
create type public.report_reason as enum (
  'minor_risk',       -- risco a menor
  'threat',           -- ameaça
  'personal_data',    -- dado pessoal exposto
  'harassment',       -- ofensa, assédio, discriminação
  'inappropriate',    -- conteúdo sexual, violento, autolesão
  'misinformation',   -- desinformação deliberada
  'copyright',        -- direitos autorais
  'spam',             -- spam, propaganda, política/religião, fórum errado
  'other'
);
create type public.report_status as enum ('open', 'resolved', 'dismissed');
create type public.report_priority as enum ('urgent', 'high', 'normal');

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  target_type public.report_target not null,
  target_id uuid not null,
  -- Organização do espaço (fórum privado ou página), para a fila dos administradores locais.
  organization_id uuid references public.organizations (id) on delete set null,
  reporter_id uuid references auth.users (id) on delete set null,
  reason public.report_reason not null,
  details text check (char_length(details) <= 1000),
  priority public.report_priority not null,
  due_at timestamptz not null,
  status public.report_status not null default 'open',
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  resolution text check (char_length(resolution) <= 1000),
  created_at timestamptz not null default now(),
  unique (target_type, target_id, reporter_id)
);

create index reports_queue_idx on public.reports (status, priority, due_at);
create index reports_target_idx on public.reports (target_type, target_id);

create type public.moderation_kind as enum (
  'hide', 'unhide', 'auto_hide', 'warning', 'suspension', 'block_proposal', 'block', 'unblock', 'remove_member'
);

-- Registro de medidas (somente inserção), base da gradação de sanções.
create table public.moderation_actions (
  id bigint generated always as identity primary key,
  kind public.moderation_kind not null,
  actor_id uuid references auth.users (id) on delete set null,
  target_user_id uuid references auth.users (id) on delete set null,
  target_type public.report_target,
  target_id uuid,
  report_id uuid references public.reports (id) on delete set null,
  reason text not null check (char_length(reason) between 3 and 1000),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index moderation_actions_user_idx on public.moderation_actions (target_user_id, created_at desc);

create trigger moderation_actions_no_update
before update or delete on public.moderation_actions
for each row execute function public.audit_log_is_append_only();

-- ---------------------------------------------------------------------------
-- Notificações internas
-- ---------------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (char_length(kind) between 3 and 60),
  title text not null check (char_length(title) between 1 and 200),
  body text check (char_length(body) <= 1000),
  link text check (link ~ '^/'),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS: nada exposto pela API pública; tudo passa pelo servidor.
-- ---------------------------------------------------------------------------

alter table public.forum_categories enable row level security;
alter table public.forums enable row level security;
alter table public.forum_access_list enable row level security;
alter table public.topics enable row level security;
alter table public.posts enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.notifications enable row level security;

revoke all on public.forum_categories, public.forums, public.forum_access_list, public.topics, public.posts,
  public.reports, public.moderation_actions, public.notifications from anon, authenticated;

-- Organizações pendentes ou recusadas não aparecem pela API pública.
drop policy organizations_select_public on public.organizations;
create policy organizations_select_public on public.organizations
  for select to anon, authenticated
  using (visibility = 'public' and status = 'active' and deleted_at is null);

-- ---------------------------------------------------------------------------
-- Categorias iniciais (Documento Mestre, 5.1)
-- ---------------------------------------------------------------------------

insert into public.forum_categories (slug, name, position) values
  ('astronomia', 'Astronomia', 1),
  ('ciencias-da-natureza', 'Ciências da natureza', 2),
  ('matematica', 'Matemática', 3),
  ('robotica', 'Robótica', 4),
  ('programacao', 'Programação', 5),
  ('foguetes-e-astronautica', 'Foguetes e astronáutica', 6),
  ('olimpiadas-cientificas', 'Olimpíadas científicas', 7),
  ('impressao-3d', 'Impressão 3D', 8),
  ('projetos-escolares', 'Projetos escolares', 9),
  ('formacao-de-professores', 'Formação de professores', 10),
  ('experimentacao-cientifica', 'Experimentação científica', 11);
