-- Fase 6 — Formação: assistente de criação de clubes, cursos e eventos
-- (inscrições, presença, certificados) e Selo Centauri.
--
-- Critérios do Selo NÃO são cadastrados aqui: a proposta aguarda aprovação do
-- Rodrigo. O painel cadastra versões de critérios em rascunho e só o
-- superadministrador as põe em vigor (mesmo modelo dos planos, D-022).
-- Preço de curso ou evento pago também só vale depois de aprovado pelo
-- superadministrador.

-- ---------------------------------------------------------------------------
-- Assistente de criação de clubes (Documento Mestre 5.5)
-- ---------------------------------------------------------------------------

create table public.wizard_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 120),
  -- Versão das regras usadas para gerar o relatório (o relatório é refeito com elas).
  rules_version text not null check (char_length(rules_version) between 1 and 40),
  answers jsonb not null,
  created_at timestamptz not null default now()
);

create index wizard_sessions_user_idx on public.wizard_sessions (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Cursos e eventos (Documento Mestre 5.9)
-- ---------------------------------------------------------------------------

create type public.offering_kind as enum ('course', 'event');
create type public.offering_format as enum ('online', 'in_person', 'hybrid');
create type public.offering_status as enum ('draft', 'pending_approval', 'published', 'cancelled', 'finished');

create table public.offerings (
  id uuid primary key default gen_random_uuid(),
  kind public.offering_kind not null,
  slug citext not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  title text not null check (char_length(title) between 3 and 140),
  summary text not null check (char_length(summary) between 10 and 300),
  description text not null default '' check (char_length(description) <= 10000),
  format public.offering_format not null,
  location text check (char_length(location) <= 300),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  workload_hours int not null default 0 check (workload_hours between 0 and 1000),
  -- null = sem limite de vagas.
  seats int check (seats is null or seats between 1 and 100000),
  registration_closes_at timestamptz,
  price_cents int not null default 0 check (price_cents between 0 and 100000000),
  -- Condição especial para filiados (Documento Mestre 5.9). Nunca maior que o preço.
  affiliate_price_cents int check (affiliate_price_cents is null or affiliate_price_cents between 0 and price_cents),
  certificate boolean not null default false,
  min_attendance_pct int not null default 75 check (min_attendance_pct between 0 and 100),
  status public.offering_status not null default 'draft',
  created_by uuid references auth.users (id) on delete set null,
  submitted_by uuid references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  published_at timestamptz,
  cancel_reason text check (char_length(cancel_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint offerings_period check (ends_at >= starts_at),
  -- Oferta paga só é publicada com aprovação registrada do preço.
  constraint offerings_paid_needs_approval check (
    price_cents = 0 or status in ('draft', 'pending_approval') or approved_at is not null
  )
);

create index offerings_published_idx on public.offerings (starts_at) where status = 'published';

create trigger offerings_set_updated_at
before update on public.offerings
for each row execute function public.set_updated_at();

-- Preço aprovado não muda: para mudar, cria-se outra oferta.
create or replace function public.offerings_freeze_price()
returns trigger language plpgsql as $$
begin
  if old.approved_at is not null and (
    new.price_cents <> old.price_cents
    or new.affiliate_price_cents is distinct from old.affiliate_price_cents
  ) then
    raise exception 'Preço aprovado não pode mudar';
  end if;
  return new;
end $$;

create trigger offerings_freeze_price
before update on public.offerings
for each row execute function public.offerings_freeze_price();

-- Encontros (aulas, dias do evento): base do controle de presença.
create table public.offering_sessions (
  id uuid primary key default gen_random_uuid(),
  offering_id uuid not null references public.offerings (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 140),
  starts_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index offering_sessions_offering_idx on public.offering_sessions (offering_id, starts_at);

create type public.registration_status as enum ('pending_payment', 'confirmed', 'cancelled');

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  offering_id uuid not null references public.offerings (id) on delete restrict,
  user_id uuid not null references auth.users (id) on delete restrict,
  status public.registration_status not null default 'pending_payment',
  price_cents int not null default 0 check (price_cents >= 0),
  affiliate_price boolean not null default false,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text check (char_length(cancel_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Uma inscrição valendo por pessoa e oferta.
create unique index registrations_one_per_user on public.registrations (offering_id, user_id)
  where status <> 'cancelled';
create index registrations_user_idx on public.registrations (user_id, created_at desc);

create trigger registrations_set_updated_at
before update on public.registrations
for each row execute function public.set_updated_at();

create table public.attendance (
  registration_id uuid not null references public.registrations (id) on delete cascade,
  session_id uuid not null references public.offering_sessions (id) on delete cascade,
  present boolean not null,
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now(),
  primary key (registration_id, session_id)
);

-- Certificado: guarda cópia dos dados impressos, para continuar válido e igual
-- mesmo se a oferta ou o nome mudarem depois. Validação pública pelo código.
create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  registration_id uuid not null unique references public.registrations (id) on delete restrict,
  holder_name text not null check (char_length(holder_name) between 2 and 80),
  offering_title text not null,
  offering_kind public.offering_kind not null,
  workload_hours int not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  issued_by uuid references auth.users (id) on delete set null,
  issued_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_reason text check (char_length(revoked_reason) <= 500)
);

-- Pagamentos passam a servir também às inscrições pagas.
alter table public.payments alter column affiliation_id drop not null;
alter table public.payments add column registration_id uuid references public.registrations (id) on delete restrict;
alter table public.payments add constraint payments_one_purpose
  check ((affiliation_id is null) <> (registration_id is null));
create index payments_registration_idx on public.payments (registration_id) where registration_id is not null;

-- ---------------------------------------------------------------------------
-- Selo Centauri (Documento Mestre 5.6 e 7.5)
-- ---------------------------------------------------------------------------

create type public.seal_version_status as enum ('draft', 'pending_approval', 'active', 'retired');

create table public.seal_criteria_versions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 120),
  -- Níveis: [{ "name": "...", "minScore": 50 }], em ordem crescente de pontuação.
  levels jsonb not null default '[]'::jsonb check (jsonb_typeof(levels) = 'array'),
  validity_months int not null check (validity_months between 1 and 120),
  -- Diferença entre avaliadores (em pontos) que pede terceiro avaliador.
  divergence_threshold int not null check (divergence_threshold between 0 and 100),
  appeal_days int not null check (appeal_days between 1 and 180),
  retry_months int not null check (retry_months between 0 and 60),
  status public.seal_version_status not null default 'draft',
  created_by uuid references auth.users (id) on delete set null,
  submitted_by uuid references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seal_versions_active_needs_approval check (status not in ('active', 'retired') or approved_at is not null)
);

-- Só uma versão em vigor por vez.
create unique index seal_versions_one_active on public.seal_criteria_versions ((true)) where status = 'active';

create trigger seal_criteria_versions_set_updated_at
before update on public.seal_criteria_versions
for each row execute function public.set_updated_at();

create table public.seal_criteria (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.seal_criteria_versions (id) on delete cascade,
  position int not null check (position between 1 and 50),
  title text not null check (char_length(title) between 3 and 140),
  description text not null default '' check (char_length(description) <= 2000),
  evidence_hint text not null default '' check (char_length(evidence_hint) <= 1000),
  points int not null check (points between 1 and 100),
  mandatory boolean not null default false,
  unique (version_id, position)
);

-- Versão aprovada não muda (regras, níveis, critérios): para mudar, cria-se outra versão.
create or replace function public.seal_versions_freeze()
returns trigger language plpgsql as $$
begin
  if old.status in ('active', 'retired') and (
    new.levels <> old.levels or new.validity_months <> old.validity_months
    or new.divergence_threshold <> old.divergence_threshold or new.appeal_days <> old.appeal_days
    or new.retry_months <> old.retry_months or new.title <> old.title
  ) then
    raise exception 'Versão aprovada dos critérios não pode mudar';
  end if;
  if old.status = 'retired' and new.status <> 'retired' then
    raise exception 'Versão encerrada não volta a valer';
  end if;
  return new;
end $$;

create trigger seal_versions_freeze
before update on public.seal_criteria_versions
for each row execute function public.seal_versions_freeze();

create or replace function public.seal_criteria_freeze()
returns trigger language plpgsql as $$
declare
  st public.seal_version_status;
begin
  select status into st from public.seal_criteria_versions
  where id = coalesce(new.version_id, old.version_id);
  -- Versão já apagada (exclusão em cascata de um rascunho): nada a proteger.
  if st is not null and st <> 'draft' then
    raise exception 'Critérios só mudam enquanto a versão é rascunho';
  end if;
  return coalesce(new, old);
end $$;

create trigger seal_criteria_freeze
before insert or update or delete on public.seal_criteria
for each row execute function public.seal_criteria_freeze();

-- Avaliadores designados pela administração.
create table public.seal_evaluators (
  user_id uuid primary key references auth.users (id) on delete cascade,
  designated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create type public.seal_application_status as enum (
  'draft', 'submitted', 'returned', 'in_review', 'decided', 'appealed', 'closed', 'withdrawn'
);

create table public.seal_applications (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.organizations (id) on delete restrict,
  version_id uuid not null references public.seal_criteria_versions (id) on delete restrict,
  status public.seal_application_status not null default 'draft',
  requested_by uuid references auth.users (id) on delete set null,
  submitted_at timestamptz,
  returned_note text check (char_length(returned_note) <= 2000),
  returned_count int not null default 0,
  -- Resultado (consolidado pela equipe Centauri).
  score numeric(5, 2),
  level text check (char_length(level) <= 60),
  opinion text check (char_length(opinion) <= 4000),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  appeal_text text check (char_length(appeal_text) <= 4000),
  appealed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Um pedido em andamento por escola.
create unique index seal_applications_one_open on public.seal_applications (school_id)
  where status in ('draft', 'submitted', 'returned', 'in_review', 'appealed');
create index seal_applications_school_idx on public.seal_applications (school_id, created_at desc);

create trigger seal_applications_set_updated_at
before update on public.seal_applications
for each row execute function public.set_updated_at();

create table public.seal_evidence (
  application_id uuid not null references public.seal_applications (id) on delete cascade,
  criterion_id uuid not null references public.seal_criteria (id) on delete restrict,
  description text not null check (char_length(description) <= 4000),
  updated_at timestamptz not null default now(),
  primary key (application_id, criterion_id)
);

create table public.seal_attachments (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.seal_applications (id) on delete cascade,
  criterion_id uuid references public.seal_criteria (id) on delete set null,
  storage_path text not null unique,
  original_name text not null check (char_length(original_name) between 1 and 200),
  file_type text not null check (file_type in ('pdf', 'png', 'jpg', 'webp')),
  size_bytes int not null check (size_bytes between 1 and 10485760),
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index seal_attachments_application_idx on public.seal_attachments (application_id);

create type public.seal_review_stage as enum ('initial', 'tiebreak', 'appeal');

create table public.seal_reviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.seal_applications (id) on delete cascade,
  evaluator_id uuid not null references auth.users (id) on delete restrict,
  stage public.seal_review_stage not null,
  assigned_by uuid references auth.users (id) on delete set null,
  assigned_at timestamptz not null default now(),
  -- Declaração de ausência de conflito de interesse, antes de ver o pedido.
  conflict_declared_at timestamptz,
  -- { "<criterion_id>": 0 | 1 | 2 } — não atende, atende parcialmente, atende plenamente.
  scores jsonb not null default '{}'::jsonb check (jsonb_typeof(scores) = 'object'),
  comments jsonb not null default '{}'::jsonb check (jsonb_typeof(comments) = 'object'),
  opinion text check (char_length(opinion) <= 4000),
  total numeric(5, 2),
  submitted_at timestamptz,
  -- Quem avaliou um pedido não volta a avaliá-lo (nem no recurso).
  unique (application_id, evaluator_id)
);

create index seal_reviews_evaluator_idx on public.seal_reviews (evaluator_id, submitted_at);

create type public.seal_award_status as enum ('active', 'suspended', 'cancelled', 'expired');

create table public.seal_awards (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.seal_applications (id) on delete restrict,
  school_id uuid not null references public.organizations (id) on delete restrict,
  level text not null check (char_length(level) between 1 and 60),
  score numeric(5, 2) not null,
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  awarded_at timestamptz not null,
  valid_until timestamptz not null,
  status public.seal_award_status not null default 'active',
  status_reason text check (char_length(status_reason) <= 1000),
  status_changed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint seal_awards_period check (valid_until > awarded_at)
);

create index seal_awards_school_idx on public.seal_awards (school_id, awarded_at desc);

-- Histórico do pedido (Documento Mestre 7.5). Somente inserção.
create table public.seal_history (
  id bigint generated always as identity primary key,
  application_id uuid not null references public.seal_applications (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  kind text not null check (char_length(kind) between 2 and 60),
  note text check (char_length(note) <= 4000),
  created_at timestamptz not null default now()
);

create index seal_history_application_idx on public.seal_history (application_id, id);

create or replace function public.seal_history_append_only()
returns trigger language plpgsql as $$
begin
  raise exception 'Histórico do Selo é somente inserção';
end $$;

create trigger seal_history_append_only
before update or delete on public.seal_history
for each row execute function public.seal_history_append_only();

-- ---------------------------------------------------------------------------
-- RLS: tudo passa pelo servidor.
-- ---------------------------------------------------------------------------

alter table public.wizard_sessions enable row level security;
alter table public.offerings enable row level security;
alter table public.offering_sessions enable row level security;
alter table public.registrations enable row level security;
alter table public.attendance enable row level security;
alter table public.certificates enable row level security;
alter table public.seal_criteria_versions enable row level security;
alter table public.seal_criteria enable row level security;
alter table public.seal_evaluators enable row level security;
alter table public.seal_applications enable row level security;
alter table public.seal_evidence enable row level security;
alter table public.seal_attachments enable row level security;
alter table public.seal_reviews enable row level security;
alter table public.seal_awards enable row level security;
alter table public.seal_history enable row level security;

revoke all on public.wizard_sessions, public.offerings, public.offering_sessions, public.registrations,
  public.attendance, public.certificates, public.seal_criteria_versions, public.seal_criteria,
  public.seal_evaluators, public.seal_applications, public.seal_evidence, public.seal_attachments,
  public.seal_reviews, public.seal_awards, public.seal_history from anon, authenticated;

-- Evidências do Selo: bucket privado, até 10 MB por arquivo.
insert into storage.buckets (id, name, public, file_size_limit)
values ('seal', 'seal', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
