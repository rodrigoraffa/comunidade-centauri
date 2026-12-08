-- Fase 4 — Conteúdo: Biblioteca Centauri, Centauri Makers, blog e CentauriCast
-- importados por RSS e eventos do calendário astronômico.
-- Regras aprovadas pelo Rodrigo em 07/12/2026: arquivos até 50 MB, vídeos só por
-- link do YouTube; material enviado por usuários só é publicado após revisão.

-- ---------------------------------------------------------------------------
-- Biblioteca e Makers
-- ---------------------------------------------------------------------------

create table public.material_categories (
  id uuid primary key default gen_random_uuid(),
  slug citext not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 2 and 80),
  position int not null default 0,
  created_at timestamptz not null default now()
);

create type public.material_kind as enum ('library', 'maker');
-- Nível de acesso ao download (Documento Mestre 5.3). Acesso por modalidade de
-- filiação chega na Fase 5, junto com as filiações.
create type public.material_access as enum ('public', 'registered', 'affiliates');
create type public.material_status as enum ('draft', 'submitted', 'published', 'rejected', 'archived');

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  kind public.material_kind not null default 'library',
  slug citext not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(title) between 3 and 160),
  summary text not null check (char_length(summary) between 10 and 600),
  -- Texto simples: descrição longa; nos Makers, instruções de montagem.
  body text check (char_length(body) <= 20000),
  -- Makers: lista de materiais (uma linha por item).
  bill_of_materials text check (char_length(bill_of_materials) <= 5000),
  category_id uuid references public.material_categories (id) on delete set null,
  education_level text check (char_length(education_level) <= 80),
  olympiad text check (char_length(olympiad) <= 80),
  tags text[] not null default '{}' check (cardinality(tags) <= 15),
  access public.material_access not null default 'public',
  -- Autoria e licença são obrigatórias para publicar (Documento Mestre 5.4).
  author_credit text not null check (char_length(author_credit) between 2 and 200),
  license text not null check (char_length(license) between 2 and 120),
  -- Vídeo só por link do YouTube (regra aprovada); validado também no servidor.
  video_url text check (video_url ~ '^https://(www\.)?(youtube\.com/watch\?v=|youtu\.be/)[A-Za-z0-9_-]{6,20}'),
  status public.material_status not null default 'draft',
  featured boolean not null default false,
  submitted_by uuid references auth.users (id) on delete set null,
  organization_id uuid references public.organizations (id) on delete set null,
  review_note text check (char_length(review_note) <= 1000),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index materials_listing_idx on public.materials (kind, status, published_at desc);
create index materials_category_idx on public.materials (category_id);

create trigger materials_set_updated_at
before update on public.materials
for each row execute function public.set_updated_at();

create table public.material_files (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials (id) on delete cascade,
  storage_path text not null unique,
  original_name text not null check (char_length(original_name) between 1 and 200),
  file_type text not null check (file_type in ('pdf', 'docx', 'pptx', 'xlsx', 'stl', 'png', 'jpeg', 'webp', 'gif', 'zip')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  sha256 char(64) not null,
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index material_files_material_idx on public.material_files (material_id);

-- ---------------------------------------------------------------------------
-- Blog do Clube e CentauriCast (importados por RSS; guardamos resumo e link)
-- ---------------------------------------------------------------------------

create type public.content_source as enum ('blog', 'podcast');

create table public.content_items (
  id uuid primary key default gen_random_uuid(),
  source public.content_source not null,
  guid text not null check (char_length(guid) between 1 and 500),
  title text not null check (char_length(title) between 1 and 300),
  link text not null check (link ~ '^https://'),
  summary text check (char_length(summary) <= 2000),
  image_url text check (image_url ~ '^https://'),
  audio_url text check (audio_url ~ '^https://'),
  duration_seconds int check (duration_seconds >= 0),
  published_at timestamptz not null,
  -- Curadoria (Documento Mestre 5.8): ocultar, destacar, corrigir metadados.
  hidden boolean not null default false,
  featured boolean not null default false,
  -- Metadado corrigido à mão não é sobrescrito pela próxima importação.
  edited_by_admin boolean not null default false,
  imported_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, guid)
);

create index content_items_listing_idx on public.content_items (source, hidden, published_at desc);

create trigger content_items_set_updated_at
before update on public.content_items
for each row execute function public.set_updated_at();

create table public.content_import_runs (
  id bigint generated always as identity primary key,
  source public.content_source not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  items_new int not null default 0,
  items_updated int not null default 0,
  error text check (char_length(error) <= 1000)
);

-- ---------------------------------------------------------------------------
-- Calendário: eventos cadastrados (os astronômicos são calculados, não guardados)
-- ---------------------------------------------------------------------------

create type public.calendar_event_kind as enum ('meteor_shower', 'observation', 'community', 'other');

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  kind public.calendar_event_kind not null,
  title text not null check (char_length(title) between 3 and 160),
  description text check (char_length(description) <= 2000),
  starts_at timestamptz not null,
  ends_at timestamptz,
  -- Chuva de meteoros: pico (starts_at) e atividade aproximada; global por natureza.
  location_note text check (char_length(location_note) <= 200),
  organization_id uuid references public.organizations (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);

create index calendar_events_time_idx on public.calendar_events (starts_at);

-- ---------------------------------------------------------------------------
-- RLS: tudo passa pelo servidor.
-- ---------------------------------------------------------------------------

alter table public.material_categories enable row level security;
alter table public.materials enable row level security;
alter table public.material_files enable row level security;
alter table public.content_items enable row level security;
alter table public.content_import_runs enable row level security;
alter table public.calendar_events enable row level security;

revoke all on public.material_categories, public.materials, public.material_files, public.content_items,
  public.content_import_runs, public.calendar_events from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Armazenamento: bucket privado; downloads só por URL assinada gerada no servidor.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('materials', 'materials', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- ---------------------------------------------------------------------------
-- Categorias iniciais (Documento Mestre 5.3)
-- ---------------------------------------------------------------------------

insert into public.material_categories (slug, name, position) values
  ('astronomia', 'Astronomia', 1),
  ('ciencias-da-natureza', 'Ciências da natureza', 2),
  ('matematica', 'Matemática', 3),
  ('robotica', 'Robótica', 4),
  ('programacao', 'Programação', 5),
  ('foguetes', 'Foguetes', 6),
  ('impressao-3d', 'Impressão 3D', 7),
  ('olimpiadas-cientificas', 'Olimpíadas científicas', 8),
  ('projetos-experimentais', 'Projetos experimentais', 9),
  ('formacao-de-professores', 'Formação de professores', 10),
  ('apoio-para-clubes', 'Materiais de apoio para clubes', 11);
