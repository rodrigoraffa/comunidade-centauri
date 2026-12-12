-- Entrada de organizações por solicitação com aprovação da administração (D-043).
-- O Clube Centauri envia o formulário ao líder; a solicitação fica registrada;
-- a administração analisa, pede ajustes, aprova (cria a organização e vincula
-- o líder como administrador) ou recusa. Nenhuma organização existente muda.

create type public.organization_request_status as enum (
  'awaiting_form',      -- aguardando preenchimento (contato recebido ou link gerado)
  'received',           -- recebida (formulário enviado)
  'in_review',          -- em análise
  'changes_requested',  -- aguardando ajustes do líder
  'approved',           -- aprovada (organização criada)
  'rejected'            -- recusada
);

create type public.organization_request_kind as enum (
  'astronomy_club', 'science_club', 'rocket_team', 'robotics_team', 'study_group', 'school', 'other'
);

create type public.organization_request_event as enum (
  'contact', 'link_created', 'submitted', 'in_review', 'changes_requested', 'note', 'approved', 'rejected'
);

create table public.organization_requests (
  id uuid primary key default gen_random_uuid(),
  status public.organization_request_status not null default 'awaiting_form',
  -- Link do formulário: só o hash (o link aparece uma vez para quem gerou).
  form_token_hash text unique check (form_token_hash is null or char_length(form_token_hash) = 64),
  form_token_expires_at timestamptz,
  -- Pedido de contato pela página pública (sem conta). IP só como hash, para o limite de envios.
  contact_name text check (char_length(contact_name) between 2 and 120),
  contact_email citext check (char_length(contact_email) <= 254),
  contact_message text check (char_length(contact_message) <= 1000),
  contact_ip_hash text check (contact_ip_hash is null or char_length(contact_ip_hash) = 64),
  -- Identificação
  org_name text not null check (char_length(org_name) between 3 and 160),
  kind public.organization_request_kind,
  linked_institution text check (char_length(linked_institution) <= 160),
  city text check (char_length(city) <= 120),
  state char(2) check (state in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR',
                                 'PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  website text check (char_length(website) <= 300),
  social_links text check (char_length(social_links) <= 500),
  -- Responsável (dados pessoais: só a administração vê)
  leader_user_id uuid references auth.users (id) on delete set null,
  leader_full_name text check (char_length(leader_full_name) <= 160),
  leader_email citext check (char_length(leader_email) <= 254),
  leader_phone text check (char_length(leader_phone) <= 30),
  leader_role text check (char_length(leader_role) <= 120),
  leader_relationship text check (char_length(leader_relationship) <= 120),
  -- Atividades
  science_areas text[] not null default '{}' check (cardinality(science_areas) <= 12),
  description text check (char_length(description) <= 3000),
  founded_on date,
  approx_members int check (approx_members between 1 and 100000),
  projects text check (char_length(projects) <= 3000),
  competitions text check (char_length(competitions) <= 2000),
  -- Análise
  changes_message text check (char_length(changes_message) <= 1000),
  decision_note text check (char_length(decision_note) <= 1000),
  admin_notes text check (char_length(admin_notes) <= 4000),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  organization_id uuid references public.organizations (id) on delete set null,
  submitted_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Formulário enviado exige os campos obrigatórios (recusa pode acontecer antes do envio).
  constraint organization_requests_submitted_fields check (
    status in ('awaiting_form', 'rejected') or (
      kind is not null and city is not null and state is not null and leader_user_id is not null
      and leader_full_name is not null and leader_email is not null and leader_phone is not null
      and leader_role is not null and description is not null and submitted_at is not null
    )
  ),
  constraint organization_requests_decided check (status not in ('approved', 'rejected') or reviewed_at is not null),
  constraint organization_requests_approved_org check (status <> 'approved' or organization_id is not null)
);

create index organization_requests_status_idx on public.organization_requests (status, created_at desc);
create index organization_requests_contact_ip_idx on public.organization_requests (contact_ip_hash, created_at desc)
  where contact_ip_hash is not null;

create trigger organization_requests_set_updated_at
before update on public.organization_requests
for each row execute function public.set_updated_at();

-- Arquivos opcionais do formulário (imagens ou PDF, até 10 MB, até 5 por solicitação).
create table public.organization_request_files (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.organization_requests (id) on delete cascade,
  storage_path text not null unique,
  original_name text not null check (char_length(original_name) between 1 and 200),
  file_type text not null check (file_type in ('pdf', 'png', 'jpeg', 'webp')),
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index organization_request_files_request_idx on public.organization_request_files (request_id);

-- Histórico das solicitações (somente inserção).
create table public.organization_request_history (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.organization_requests (id) on delete restrict,
  event public.organization_request_event not null,
  actor_id uuid references auth.users (id) on delete set null,
  note text check (char_length(note) <= 1000),
  occurred_at timestamptz not null default now()
);

create index organization_request_history_idx on public.organization_request_history (request_id, occurred_at);

create or replace function public.organization_request_history_is_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Exceção única: exclusão da conta de quem agiu zera actor_id (on delete set null).
  if tg_op = 'UPDATE' and new.actor_id is null
     and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then
    return new;
  end if;
  raise exception 'Histórico de solicitações é somente inserção' using errcode = 'P0001';
end $$;

create trigger organization_request_history_no_update
before update or delete on public.organization_request_history
for each row execute function public.organization_request_history_is_append_only();

create trigger organization_request_history_no_truncate
before truncate on public.organization_request_history
for each statement execute function public.organization_request_history_is_append_only();

revoke execute on function public.organization_request_history_is_append_only() from public, anon, authenticated;

-- Armazenamento: bucket privado, até 10 MB; download só por URL assinada no servidor.
insert into storage.buckets (id, name, public, file_size_limit)
values ('organization-requests', 'organization-requests', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Perguntas frequentes iniciais da página /cadastrar-organizacao (editáveis em /admin/paginas).
insert into public.site_faqs (page, question, answer, position) values
  ('organizacoes', 'Quanto custa cadastrar a organização?',
   'Nada. A entrada na rede é gratuita. A assinatura de Membro Apoiador é individual, feita pelo Instagram, e não é exigida para participar das atividades da organização.', 10),
  ('organizacoes', 'Os integrantes precisam assinar?',
   'Não. Integrantes participam das atividades da organização sem assinatura. As áreas exclusivas da Comunidade continuam sendo só para quem é Membro Apoiador.', 20),
  ('organizacoes', 'Quem pode preencher o formulário?',
   'Um adulto responsável pela organização (professor, coordenador ou fundador), com conta gratuita na Comunidade Centauri. Ele vira administrador da organização depois da aprovação.', 30),
  ('organizacoes', 'Quanto tempo demora a análise?',
   'A equipe do Clube Centauri analisa cada solicitação manualmente. Se faltar alguma informação, pedimos ajustes pelo mesmo link do formulário.', 40);

-- RLS: fechadas para a API pública.
alter table public.organization_requests enable row level security;
alter table public.organization_request_files enable row level security;
alter table public.organization_request_history enable row level security;
revoke all on public.organization_requests, public.organization_request_files, public.organization_request_history
  from anon, authenticated;
