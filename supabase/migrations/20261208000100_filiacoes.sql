-- Fase 5 — Filiações, pagamentos (somente sandbox/simulador) e Central de Suporte.
-- Preços NÃO são definidos aqui: planos são cadastrados no painel e só valem
-- depois de aprovados pelo superadministrador (Documento Mestre 4.2).
-- Provedor de pagamento ainda pendente (Rodrigo escolheu "decidir depois" em
-- 08/12/2026): cobranças passam por um adaptador; hoje só existe o simulador.

-- ---------------------------------------------------------------------------
-- Planos
-- ---------------------------------------------------------------------------

create type public.affiliation_modality as enum ('individual', 'institutional', 'group');
create type public.plan_status as enum ('draft', 'pending_approval', 'active', 'retired');

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  modality public.affiliation_modality not null,
  name text not null check (char_length(name) between 3 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  -- Lista de benefícios mostrada na página (texto livre, um por item).
  benefits text[] not null default '{}' check (cardinality(benefits) <= 20),
  price_cents int not null check (price_cents between 0 and 100000000),
  duration_months int not null check (duration_months between 1 and 36),
  -- Direitos verificados pela camada de permissões.
  grants_exclusive_materials boolean not null default false,
  grants_private_forums boolean not null default false,
  status public.plan_status not null default 'draft',
  created_by uuid references auth.users (id) on delete set null,
  submitted_by uuid references auth.users (id) on delete set null,
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Só a administração aprova; ativo exige registro da aprovação.
  constraint plans_active_needs_approval check (status not in ('active', 'retired') or approved_at is not null)
);

create trigger plans_set_updated_at
before update on public.plans
for each row execute function public.set_updated_at();

-- Plano aprovado não muda preço, duração nem direitos: para mudar, cria-se outro plano.
create or replace function public.plans_freeze_approved()
returns trigger language plpgsql as $$
begin
  if old.status in ('active', 'retired') and (
    new.price_cents <> old.price_cents or new.duration_months <> old.duration_months
    or new.modality <> old.modality
    or new.grants_exclusive_materials <> old.grants_exclusive_materials
    or new.grants_private_forums <> old.grants_private_forums
  ) then
    raise exception 'Plano aprovado não pode mudar preço, duração, modalidade ou direitos';
  end if;
  if old.status = 'retired' and new.status <> 'retired' then
    raise exception 'Plano encerrado não volta a ser vendido';
  end if;
  return new;
end $$;

create trigger plans_freeze_approved
before update on public.plans
for each row execute function public.plans_freeze_approved();

-- ---------------------------------------------------------------------------
-- Filiações: cada linha é um período contratado (contratação ou renovação).
-- ---------------------------------------------------------------------------

create type public.affiliation_status as enum ('pending_payment', 'active', 'expired', 'cancelled');

create table public.affiliations (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete restrict,
  modality public.affiliation_modality not null,
  holder_user_id uuid references auth.users (id) on delete restrict,
  holder_organization_id uuid references public.organizations (id) on delete restrict,
  status public.affiliation_status not null default 'pending_payment',
  -- Definidos quando o pagamento é confirmado.
  starts_at timestamptz,
  ends_at timestamptz,
  auto_renew boolean not null default false,
  renewal_of uuid references public.affiliations (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  cancelled_at timestamptz,
  cancel_reason text check (char_length(cancel_reason) <= 500),
  -- Avisos de vencimento já enviados (dias antes), para não repetir.
  expiry_notices int[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint affiliations_one_holder check ((holder_user_id is null) <> (holder_organization_id is null)),
  constraint affiliations_holder_by_modality check (
    (modality = 'individual' and holder_user_id is not null)
    or (modality in ('institutional', 'group') and holder_organization_id is not null)
  ),
  constraint affiliations_period check (
    (status in ('pending_payment') and starts_at is null)
    or (status = 'cancelled')
    or (starts_at is not null and ends_at is not null and ends_at > starts_at)
  )
);

create index affiliations_user_idx on public.affiliations (holder_user_id) where holder_user_id is not null;
create index affiliations_org_idx on public.affiliations (holder_organization_id) where holder_organization_id is not null;
create index affiliations_active_idx on public.affiliations (ends_at) where status = 'active';

create trigger affiliations_set_updated_at
before update on public.affiliations
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Pagamentos
-- ---------------------------------------------------------------------------

create type public.payment_method as enum ('pix', 'card', 'boleto');
create type public.payment_status as enum ('pending', 'paid', 'overdue', 'failed', 'cancelled', 'refunded');

create sequence public.payment_receipt_seq;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  affiliation_id uuid not null references public.affiliations (id) on delete restrict,
  amount_cents int not null check (amount_cents >= 0),
  method public.payment_method not null,
  status public.payment_status not null default 'pending',
  provider text not null check (provider ~ '^[a-z0-9_]{2,30}$'),
  provider_ref text,
  pix_code text check (char_length(pix_code) <= 1000),
  checkout_url text check (checkout_url is null or checkout_url ~ '^(https://|/)'),
  due_date date not null,
  paid_at timestamptz,
  refunded_at timestamptz,
  -- Número do comprovante, gerado na confirmação.
  receipt_number text unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_ref)
);

create index payments_affiliation_idx on public.payments (affiliation_id);
create index payments_open_idx on public.payments (due_date) where status in ('pending', 'overdue');

create trigger payments_set_updated_at
before update on public.payments
for each row execute function public.set_updated_at();

-- Eventos recebidos do provedor (webhooks): guardados para idempotência e auditoria.
create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  payment_id uuid references public.payments (id) on delete set null,
  status public.payment_status,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  unique (provider, event_id)
);

-- ---------------------------------------------------------------------------
-- Central de Suporte (Documento Mestre 5.10)
-- ---------------------------------------------------------------------------

create type public.ticket_category as enum (
  'platform', 'technical', 'affiliation', 'library', 'clubs', 'seal', 'courses', 'partnership', 'other'
);
create type public.ticket_status as enum ('open', 'in_progress', 'waiting_user', 'resolved', 'closed');

create sequence public.ticket_number_seq;

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  number int not null unique default nextval('public.ticket_number_seq'),
  owner_id uuid not null references auth.users (id) on delete restrict,
  category public.ticket_category not null,
  subject text not null check (char_length(subject) between 5 and 160),
  status public.ticket_status not null default 'open',
  assigned_to uuid references auth.users (id) on delete set null,
  resolution text check (char_length(resolution) <= 4000),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tickets_owner_idx on public.tickets (owner_id, created_at desc);
create index tickets_open_idx on public.tickets (status, created_at) where status in ('open', 'in_progress', 'waiting_user');

create trigger tickets_set_updated_at
before update on public.tickets
for each row execute function public.set_updated_at();

create table public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 8000),
  -- Nota interna da equipe: não aparece para quem abriu o chamado.
  internal boolean not null default false,
  created_at timestamptz not null default now()
);

create index ticket_messages_ticket_idx on public.ticket_messages (ticket_id, created_at);

create table public.ticket_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  storage_path text not null unique,
  original_name text not null check (char_length(original_name) between 1 and 200),
  file_type text not null check (file_type in ('pdf', 'png', 'jpg', 'webp')),
  size_bytes int not null check (size_bytes between 1 and 10485760),
  uploaded_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index ticket_attachments_ticket_idx on public.ticket_attachments (ticket_id);

-- ---------------------------------------------------------------------------
-- RLS: tudo passa pelo servidor.
-- ---------------------------------------------------------------------------

alter table public.plans enable row level security;
alter table public.affiliations enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.ticket_attachments enable row level security;

revoke all on public.plans, public.affiliations, public.payments, public.payment_events, public.tickets,
  public.ticket_messages, public.ticket_attachments from anon, authenticated;
revoke all on sequence public.payment_receipt_seq, public.ticket_number_seq from anon, authenticated;

-- Anexos de chamados: bucket privado, até 10 MB.
insert into storage.buckets (id, name, public, file_size_limit)
values ('tickets', 'tickets', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
