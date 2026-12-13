-- Defesa Planetária (D-046): campanhas de busca por asteroides (Centauri Astronomy
-- Club Asteroid Search, em colaboração com a IASC), Central de Treinamento,
-- Estação de Análise, Biblioteca do Pesquisador, XP, conquistas e certificados.
--
-- Todas as tabelas ficam fechadas para a API pública (RLS ligada e sem acesso para
-- anon/authenticated): leitura e escrita passam pelo servidor, que aplica a camada
-- de permissões (src/modules/permissions). Nada existente é alterado.
--
-- Arquivos: a Biblioteca do Pesquisador usa o bucket privado `materials`
-- (prefixo defesa-planetaria/, 50 MB por arquivo, D-018); logos e capas usam o
-- bucket privado `logos` (prefixo defesa-planetaria/, 1 MB, PNG/JPEG/WebP).

-- ---------------------------------------------------------------------------
-- Configurações do módulo (linha única): textos institucionais, logos e ranking
-- ---------------------------------------------------------------------------

create table public.asteroid_settings (
  id smallint primary key default 1 check (id = 1),
  title text not null default 'Defesa Planetária' check (char_length(title) between 3 and 80),
  tagline text not null check (char_length(tagline) between 3 and 300),
  hero_subtitle text not null check (char_length(hero_subtitle) between 3 and 300),
  description text not null check (char_length(description) between 3 and 5000),
  highlight text not null check (char_length(highlight) between 3 and 200),
  partnership_title text not null check (char_length(partnership_title) between 3 and 200),
  partnership_subtitle text not null check (char_length(partnership_subtitle) between 3 and 200),
  how_to_participate text not null default '' check (char_length(how_to_participate) <= 5000),
  -- Logo da IASC só depois de autorização de uso da marca (D-046).
  partner_logo_path text,
  partner_logo_alt text not null default 'IASC' check (char_length(partner_logo_alt) <= 120),
  ranking_enabled boolean not null default false,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create trigger asteroid_settings_set_updated_at
before update on public.asteroid_settings
for each row execute function public.set_updated_at();

insert into public.asteroid_settings (tagline, hero_subtitle, description, highlight, partnership_title, partnership_subtitle, how_to_participate)
values (
  'Ciência cidadã na busca por asteroides e na proteção do nosso planeta.',
  'Participe da busca por asteroides. Investigue o Universo. Contribua com a ciência.',
  E'A Defesa Planetária é uma iniciativa da Comunidade Centauri dedicada à formação de novos pesquisadores e à participação em projetos reais de ciência cidadã.\n\nPor meio da CENTAURI ASTRONOMY CLUB ASTEROID SEARCH, em parceria com a International Astronomical Search Collaboration (IASC), nossos participantes têm a oportunidade de analisar imagens astronômicas profissionais, identificar objetos em movimento e contribuir com pesquisas relacionadas ao monitoramento de pequenos corpos do Sistema Solar.\n\nOs participantes trabalham com imagens inéditas obtidas pelos telescópios do projeto Pan-STARRS, instalados no Havaí, utilizando softwares especializados em astrometria.\n\nMais do que estudar astronomia, os participantes experimentam o processo de investigação científica.',
  'O próximo asteroide pode ser descoberto por você.',
  'Centauri Astronomy Club Asteroid Search',
  'In collaboration with IASC',
  E'1. Crie sua conta gratuita na Comunidade Centauri.\n2. Assista aos vídeos da Central de Treinamento.\n3. Inscreva-se na próxima campanha durante o período de inscrições.\n4. Analise as imagens com a sua equipe e registre as detecções nas plataformas indicadas pela coordenação.'
);

-- ---------------------------------------------------------------------------
-- Campanhas
-- ---------------------------------------------------------------------------

create type public.asteroid_campaign_status as enum (
  'awaiting_registration', 'registration_open', 'registration_closed', 'in_progress', 'completed', 'cancelled'
);
create type public.asteroid_registration_mode as enum ('internal', 'external', 'none');

create table public.asteroid_campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  number int check (number between 1 and 999),
  year int not null check (year between 2000 and 2200),
  title text not null check (char_length(title) between 3 and 200),
  summary text not null default '' check (char_length(summary) <= 500),
  about text not null default '' check (char_length(about) <= 10000),
  -- Datas (dia inteiro, fuso de São Paulo). Inscrições são opcionais (campanha só com convite).
  registration_starts_on date,
  registration_ends_on date,
  starts_on date not null,
  ends_on date not null,
  -- Status calculado pelas datas; preenchido, o status manual vence (ex.: cancelada).
  status_override public.asteroid_campaign_status,
  registration_mode public.asteroid_registration_mode not null default 'internal',
  registration_url text check (registration_url is null or registration_url ~ '^https://[^\s]+$'),
  participation_info text not null default '' check (char_length(participation_info) <= 5000),
  -- Números públicos informados pela coordenação. Vazio = contado do que está cadastrado.
  public_teams_count int check (public_teams_count >= 0),
  public_participants_count int check (public_participants_count >= 0),
  preliminary_detections_count int check (preliminary_detections_count >= 0),
  provisional_detections_count int check (provisional_detections_count >= 0),
  results_summary text not null default '' check (char_length(results_summary) <= 5000),
  certificates_info text not null default '' check (char_length(certificates_info) <= 3000),
  workload_hours int check (workload_hours between 1 and 1000),
  published boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asteroid_campaigns_dates check (ends_on >= starts_on),
  constraint asteroid_campaigns_registration check (
    (registration_starts_on is null and registration_ends_on is null)
    or (registration_starts_on is not null and registration_ends_on is not null and registration_ends_on >= registration_starts_on)
  ),
  constraint asteroid_campaigns_external_url check (registration_mode <> 'external' or registration_url is not null)
);

create index asteroid_campaigns_dates_idx on public.asteroid_campaigns (starts_on desc) where published;

create trigger asteroid_campaigns_set_updated_at
before update on public.asteroid_campaigns
for each row execute function public.set_updated_at();

-- Cronograma (etapas) de cada campanha.
create table public.asteroid_campaign_milestones (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.asteroid_campaigns (id) on delete cascade,
  starts_on date not null,
  ends_on date,
  title text not null check (char_length(title) between 2 and 200),
  description text not null default '' check (char_length(description) <= 2000),
  created_at timestamptz not null default now(),
  constraint asteroid_milestones_dates check (ends_on is null or ends_on >= starts_on)
);

create index asteroid_milestones_campaign_idx on public.asteroid_campaign_milestones (campaign_id, starts_on);

-- ---------------------------------------------------------------------------
-- Equipes e participantes
-- ---------------------------------------------------------------------------

create table public.asteroid_teams (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.asteroid_campaigns (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  organization_id uuid references public.organizations (id) on delete set null,
  institution text not null default '' check (char_length(institution) <= 200),
  city text not null default '' check (char_length(city) <= 120),
  created_at timestamptz not null default now(),
  unique (campaign_id, name)
);

create index asteroid_teams_campaign_idx on public.asteroid_teams (campaign_id);

create type public.asteroid_participant_status as enum ('applied', 'active', 'withdrawn', 'rejected');

create table public.asteroid_participants (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.asteroid_campaigns (id) on delete cascade,
  -- Conta na plataforma (opcional: a coordenação pode cadastrar quem ainda não tem conta).
  user_id uuid references auth.users (id) on delete set null,
  team_id uuid references public.asteroid_teams (id) on delete set null,
  -- Nome para o certificado (privado: só a pessoa e a coordenação veem).
  full_name text not null check (char_length(full_name) between 2 and 120),
  status public.asteroid_participant_status not null default 'applied',
  application_note text not null default '' check (char_length(application_note) <= 1000),
  -- Participação ativa validada pela coordenação (condição do certificado e do XP).
  validated_at timestamptz,
  validated_by uuid references auth.users (id) on delete set null,
  completed_at timestamptz,
  coordination_notes text not null default '' check (char_length(coordination_notes) <= 2000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index asteroid_participants_user_idx on public.asteroid_participants (campaign_id, user_id) where user_id is not null;
create index asteroid_participants_team_idx on public.asteroid_participants (team_id);
create index asteroid_participants_by_user_idx on public.asteroid_participants (user_id);

create trigger asteroid_participants_set_updated_at
before update on public.asteroid_participants
for each row execute function public.set_updated_at();

-- A equipe precisa ser da mesma campanha.
create or replace function public.asteroid_participant_team_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.team_id is not null and not exists (
    select 1 from public.asteroid_teams t where t.id = new.team_id and t.campaign_id = new.campaign_id
  ) then
    raise exception 'A equipe não pertence a esta campanha.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger asteroid_participants_team_check
before insert or update of team_id, campaign_id on public.asteroid_participants
for each row execute function public.asteroid_participant_team_check();

-- ---------------------------------------------------------------------------
-- Detecções (sempre preliminares até confirmação externa; nunca "descobertas")
-- ---------------------------------------------------------------------------

create type public.asteroid_detection_status as enum ('preliminary', 'provisional', 'not_confirmed');

create table public.asteroid_detections (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.asteroid_campaigns (id) on delete cascade,
  team_id uuid references public.asteroid_teams (id) on delete set null,
  designation text not null check (char_length(designation) between 1 and 60),
  observed_on date,
  status public.asteroid_detection_status not null default 'preliminary',
  notes text not null default '' check (char_length(notes) <= 2000),
  -- Validação da coordenação: só então os participantes creditados recebem XP.
  validated_at timestamptz,
  validated_by uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index asteroid_detections_campaign_idx on public.asteroid_detections (campaign_id);

create trigger asteroid_detections_set_updated_at
before update on public.asteroid_detections
for each row execute function public.set_updated_at();

create table public.asteroid_detection_credits (
  detection_id uuid not null references public.asteroid_detections (id) on delete cascade,
  participant_id uuid not null references public.asteroid_participants (id) on delete cascade,
  primary key (detection_id, participant_id)
);

-- ---------------------------------------------------------------------------
-- Central de Treinamento e Estação de Análise
-- ---------------------------------------------------------------------------

create table public.asteroid_training_videos (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 200),
  description text not null default '' check (char_length(description) <= 3000),
  -- Só o identificador de 11 caracteres do YouTube (o painel aceita a URL e extrai).
  youtube_id text check (youtube_id is null or youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  position int not null default 0 check (position between 0 and 999),
  published boolean not null default false,
  -- Regra de XP ganha ao marcar o vídeo como concluído (ex.: training_intro).
  xp_rule_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger asteroid_training_videos_set_updated_at
before update on public.asteroid_training_videos
for each row execute function public.set_updated_at();

create table public.asteroid_video_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  video_id uuid not null references public.asteroid_training_videos (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create table public.asteroid_platforms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  purpose text not null default '' check (char_length(purpose) <= 2000),
  instructions text not null default '' check (char_length(instructions) <= 5000),
  url text check (url is null or url ~ '^https://[^\s]+$'),
  logo_path text,
  position int not null default 0 check (position between 0 and 999),
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger asteroid_platforms_set_updated_at
before update on public.asteroid_platforms
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Biblioteca do Pesquisador
-- ---------------------------------------------------------------------------

create table public.asteroid_resource_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 120),
  position int not null default 0 check (position between 0 and 999)
);

create type public.asteroid_resource_level as enum ('basic', 'intermediate', 'advanced');
create type public.asteroid_resource_kind as enum ('file', 'link');

create table public.asteroid_resources (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.asteroid_resource_categories (id) on delete restrict,
  campaign_id uuid references public.asteroid_campaigns (id) on delete set null,
  title text not null check (char_length(title) between 3 and 200),
  description text not null default '' check (char_length(description) <= 3000),
  level public.asteroid_resource_level not null default 'basic',
  kind public.asteroid_resource_kind not null,
  file_path text,
  file_name text check (file_name is null or char_length(file_name) <= 200),
  mime_type text,
  size_bytes bigint check (size_bytes is null or size_bytes between 1 and 52428800),
  external_url text check (external_url is null or external_url ~ '^https://[^\s]+$'),
  cover_path text,
  published boolean not null default false,
  published_at timestamptz,
  xp_rule_key text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asteroid_resources_link check (kind <> 'link' or external_url is not null)
);

create index asteroid_resources_category_idx on public.asteroid_resources (category_id) where published;

create trigger asteroid_resources_set_updated_at
before update on public.asteroid_resources
for each row execute function public.set_updated_at();

create table public.asteroid_resource_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  resource_id uuid not null references public.asteroid_resources (id) on delete cascade,
  first_accessed_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (user_id, resource_id)
);

-- ---------------------------------------------------------------------------
-- Gamificação: regras de XP, atividades, lançamentos e conquistas
-- (pontuação gamificada; não é reconhecimento científico oficial)
-- ---------------------------------------------------------------------------

create table public.asteroid_xp_rules (
  key text primary key check (key ~ '^[a-z_]{3,40}$'),
  label text not null check (char_length(label) between 3 and 120),
  points int not null check (points between 0 and 10000),
  -- true: o XP só entra depois da validação da coordenação.
  requires_validation boolean not null default true,
  active boolean not null default true,
  position int not null default 0
);

insert into public.asteroid_xp_rules (key, label, points, requires_validation, position) values
  ('training_intro', 'Concluir o treinamento introdutório', 50, false, 10),
  ('training_material', 'Acessar e concluir material de treinamento', 20, false, 20),
  ('guided_activity', 'Participar de atividade orientada', 30, true, 30),
  ('campaign_finished', 'Finalizar uma campanha', 100, true, 40),
  ('active_participation', 'Participação ativa validada', 50, true, 50),
  ('detection_validated', 'Detecção preliminar validada pela coordenação', 40, true, 60);

create type public.asteroid_activity_status as enum ('pending', 'validated', 'rejected');

create table public.asteroid_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  campaign_id uuid references public.asteroid_campaigns (id) on delete set null,
  rule_key text not null references public.asteroid_xp_rules (key) on delete restrict,
  description text not null check (char_length(description) between 3 and 500),
  status public.asteroid_activity_status not null default 'pending',
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index asteroid_activities_status_idx on public.asteroid_activities (status, created_at);
create index asteroid_activities_user_idx on public.asteroid_activities (user_id);

-- Lançamentos de XP: somente inserção. Ajuste = novo lançamento (negativo ou positivo).
create table public.asteroid_xp_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  points int not null check (points between -10000 and 10000 and points <> 0),
  rule_key text references public.asteroid_xp_rules (key) on delete set null,
  campaign_id uuid references public.asteroid_campaigns (id) on delete set null,
  -- Origem única (ex.: video:<id>, activity:<id>) para não pontuar duas vezes.
  source text check (source is null or char_length(source) <= 120),
  reason text not null check (char_length(reason) between 3 and 300),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index asteroid_xp_source_idx on public.asteroid_xp_transactions (user_id, source) where source is not null;
create index asteroid_xp_user_idx on public.asteroid_xp_transactions (user_id);

create or replace function public.asteroid_xp_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Lançamentos de XP não podem ser alterados nem apagados.' using errcode = 'insufficient_privilege';
end;
$$;

create trigger asteroid_xp_no_update
before update or delete on public.asteroid_xp_transactions
for each row execute function public.asteroid_xp_append_only();

create type public.asteroid_achievement_criterion as enum (
  'training_completed', 'campaigns_joined', 'campaigns_validated', 'detections_validated', 'xp_total', 'manual'
);

create table public.asteroid_achievements (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9_]{3,40}$'),
  name text not null check (char_length(name) between 2 and 80),
  description text not null check (char_length(description) between 3 and 300),
  icon text not null default 'medal' check (icon ~ '^[a-z-]{2,30}$'),
  criterion public.asteroid_achievement_criterion not null,
  threshold int not null default 1 check (threshold between 1 and 100000),
  position int not null default 0 check (position between 0 and 999),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.asteroid_achievements (key, name, description, icon, criterion, threshold, position) values
  ('primeiro_contato', 'Primeiro Contato', 'Concluiu o treinamento inicial.', 'radar', 'training_completed', 1, 10),
  ('olhos_no_ceu', 'Olhos no Céu', 'Participou da primeira campanha.', 'eye', 'campaigns_joined', 1, 20),
  ('cacador_de_asteroides', 'Caçador de Asteroides', 'Participou ativamente de uma campanha (participação validada pela coordenação).', 'target', 'campaigns_validated', 1, 30),
  ('pesquisador_centauri', 'Pesquisador Centauri', 'Participou de duas campanhas.', 'telescope', 'campaigns_validated', 2, 40),
  ('defensor_planetario', 'Defensor Planetário', 'Participou de três campanhas.', 'shield', 'campaigns_validated', 3, 50),
  ('contribuidor_cientifico', 'Contribuidor Científico', 'Teve uma contribuição preliminar validada pela coordenação.', 'sparkles', 'detections_validated', 1, 60),
  ('tripulacao_de_elite', 'Tripulação de Elite', 'Conquista especial concedida pela coordenação.', 'rocket', 'manual', 1, 70);

create table public.asteroid_user_achievements (
  user_id uuid not null references auth.users (id) on delete cascade,
  achievement_id uuid not null references public.asteroid_achievements (id) on delete cascade,
  awarded_at timestamptz not null default now(),
  -- Preenchido quando concedida à mão pela coordenação.
  awarded_by uuid references auth.users (id) on delete set null,
  primary key (user_id, achievement_id)
);

-- Preferência do participante: aparecer ou não no ranking (menores nunca aparecem pelo nome).
create table public.asteroid_member_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  show_in_ranking boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Certificados
-- ---------------------------------------------------------------------------

create table public.asteroid_certificate_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 3 and 120),
  -- Texto com marcadores {campanha}, {periodo}, {carga_horaria}, {equipe}.
  body text not null check (char_length(body) between 10 and 2000),
  signer_name text not null default '' check (char_length(signer_name) <= 120),
  signer_role text not null default '' check (char_length(signer_role) <= 120),
  -- Mostrar a menção à colaboração com a IASC (conforme as regras de uso da marca).
  show_partner boolean not null default true,
  partner_line text not null default 'Em colaboração com a International Astronomical Search Collaboration (IASC)'
    check (char_length(partner_line) <= 200),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index asteroid_certificate_templates_default_idx on public.asteroid_certificate_templates (is_default) where is_default;

create trigger asteroid_certificate_templates_set_updated_at
before update on public.asteroid_certificate_templates
for each row execute function public.set_updated_at();

insert into public.asteroid_certificate_templates (name, body, is_default) values (
  'Modelo padrão de participação',
  'participou da {campanha}, realizada de {periodo}, analisando imagens astronômicas na busca por asteroides, como atividade de ciência cidadã da Defesa Planetária da Comunidade Centauri.',
  true
);

alter table public.asteroid_campaigns
  add column certificate_template_id uuid references public.asteroid_certificate_templates (id) on delete set null;

create table public.asteroid_certificates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$'),
  participant_id uuid not null unique references public.asteroid_participants (id) on delete restrict,
  -- Dados congelados na emissão.
  holder_name text not null check (char_length(holder_name) between 2 and 120),
  campaign_title text not null,
  period_label text not null,
  body text not null,
  signer_name text not null default '',
  signer_role text not null default '',
  partner_line text,
  issued_by uuid references auth.users (id) on delete set null,
  issued_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_reason text check (char_length(revoked_reason) <= 500)
);

-- ---------------------------------------------------------------------------
-- Dados iniciais: categorias, plataformas (a preencher), vídeos (a preencher)
-- e as três campanhas informadas pelo Rodrigo em 13/12/2026.
-- ---------------------------------------------------------------------------

insert into public.asteroid_resource_categories (name, position) values
  ('Introdução à Defesa Planetária', 10),
  ('Fundamentos de Astrometria', 20),
  ('Treinamento em Softwares', 30),
  ('Manual das Campanhas', 40),
  ('Materiais Complementares', 50);

-- Nome, descrição e endereço das plataformas ficam para a administração (não presumimos quais são).
insert into public.asteroid_platforms (name, position, published) values
  ('Plataforma de análise 1', 10, true),
  ('Plataforma de análise 2', 20, true);

insert into public.asteroid_training_videos (title, description, position, published, xp_rule_key) values
  ('Vídeo 01 — Introdução à Defesa Planetária', 'O que é defesa planetária, por que monitoramos pequenos corpos do Sistema Solar e como funciona a busca por asteroides.', 10, true, 'training_intro'),
  ('Vídeo 02 — Treinamento em Busca por Asteroides', 'Passo a passo da análise das imagens e do uso do software de astrometria nas campanhas.', 20, true, 'training_material');

insert into public.asteroid_campaigns (
  slug, number, year, title, summary, starts_on, ends_on, registration_mode,
  public_teams_count, public_participants_count, preliminary_detections_count, results_summary, published
) values (
  'campanha-01-2026', 1, 2026, 'Centauri Astronomy Club Asteroid Search — 1ª Campanha',
  'Primeira campanha de busca por asteroides da Comunidade Centauri, em colaboração com a IASC.',
  '2026-11-05', '2026-12-09', 'none', 10, 40, 8,
  'As equipes registraram 8 detecções preliminares. Detecções preliminares ainda não são asteroides confirmados nem descobertas oficiais: dependem da confirmação por observações posteriores.',
  true
);

insert into public.asteroid_campaigns (
  slug, number, year, title, summary, registration_starts_on, registration_ends_on, starts_on, ends_on, registration_mode, published
) values
  ('campanha-02-2027', 2, 2027, '2ª Campanha Centauri Astronomy Club Asteroid Search',
   'Segunda campanha de busca por asteroides, em fevereiro de 2027.',
   '2027-01-10', '2027-01-20', '2027-02-01', '2027-02-25', 'internal', true),
  ('campanha-03-2027', 3, 2027, '3ª Campanha Centauri Astronomy Club Asteroid Search',
   'Terceira campanha de busca por asteroides, entre abril e maio de 2027.',
   '2027-04-01', '2027-04-10', '2027-04-30', '2027-05-25', 'internal', true);

-- ---------------------------------------------------------------------------
-- RLS: tabelas fechadas para a API pública.
-- ---------------------------------------------------------------------------

alter table public.asteroid_settings enable row level security;
alter table public.asteroid_campaigns enable row level security;
alter table public.asteroid_campaign_milestones enable row level security;
alter table public.asteroid_teams enable row level security;
alter table public.asteroid_participants enable row level security;
alter table public.asteroid_detections enable row level security;
alter table public.asteroid_detection_credits enable row level security;
alter table public.asteroid_training_videos enable row level security;
alter table public.asteroid_video_progress enable row level security;
alter table public.asteroid_platforms enable row level security;
alter table public.asteroid_resource_categories enable row level security;
alter table public.asteroid_resources enable row level security;
alter table public.asteroid_resource_progress enable row level security;
alter table public.asteroid_xp_rules enable row level security;
alter table public.asteroid_activities enable row level security;
alter table public.asteroid_xp_transactions enable row level security;
alter table public.asteroid_achievements enable row level security;
alter table public.asteroid_user_achievements enable row level security;
alter table public.asteroid_member_prefs enable row level security;
alter table public.asteroid_certificate_templates enable row level security;
alter table public.asteroid_certificates enable row level security;

revoke all on
  public.asteroid_settings, public.asteroid_campaigns, public.asteroid_campaign_milestones, public.asteroid_teams,
  public.asteroid_participants, public.asteroid_detections, public.asteroid_detection_credits,
  public.asteroid_training_videos, public.asteroid_video_progress, public.asteroid_platforms,
  public.asteroid_resource_categories, public.asteroid_resources, public.asteroid_resource_progress,
  public.asteroid_xp_rules, public.asteroid_activities, public.asteroid_xp_transactions, public.asteroid_achievements,
  public.asteroid_user_achievements, public.asteroid_member_prefs, public.asteroid_certificate_templates,
  public.asteroid_certificates
from anon, authenticated;
