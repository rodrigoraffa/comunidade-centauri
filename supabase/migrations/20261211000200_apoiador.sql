-- Membro Apoiador (D-039): filiação individual liberada por aprovação manual da
-- assinatura do Instagram. Não existe API da Meta para consultar assinantes,
-- então a administração confere no app e aprova no painel.
--
-- Nada é apagado: as colunas novas têm valores padrão que mantêm o
-- comportamento atual de todas as linhas existentes.

-- ---------------------------------------------------------------------------
-- Planos
-- ---------------------------------------------------------------------------

alter table public.plans
  add column channel public.plan_channel not null default 'internal',
  add column grants_supporter_area boolean not null default false;

-- A cobrança de plano do Instagram é feita lá: o site não guarda preço próprio.
alter table public.plans
  add constraint plans_instagram_no_price check (channel <> 'instagram' or price_cents = 0);

-- Plano aprovado continua congelado, agora incluindo canal e direito de apoiador.
create or replace function public.plans_freeze_approved()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.status in ('active', 'retired') and (
    new.price_cents <> old.price_cents or new.duration_months <> old.duration_months
    or new.modality <> old.modality
    or new.channel <> old.channel
    or new.grants_exclusive_materials <> old.grants_exclusive_materials
    or new.grants_private_forums <> old.grants_private_forums
    or new.grants_supporter_area <> old.grants_supporter_area
  ) then
    raise exception 'Plano aprovado não pode mudar preço, duração, modalidade, canal ou direitos';
  end if;
  if old.status = 'retired' and new.status <> 'retired' then
    raise exception 'Plano encerrado não volta a ser vendido';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Filiações: origem, aprovação manual e suspensão
-- ---------------------------------------------------------------------------

alter table public.affiliations
  add column source public.affiliation_source not null default 'payment',
  add column approved_by uuid references auth.users (id) on delete set null,
  add column validated_at timestamptz,
  -- Data em que a administração deve conferir de novo a assinatura (antes de ends_at).
  add column review_due_at timestamptz,
  add column suspended_at timestamptz,
  add column suspended_by uuid references auth.users (id) on delete set null,
  add column suspension_reason text check (char_length(suspension_reason) <= 500);

-- Filiação que não veio de pagamento só fica ativa (ou suspensa) com aprovação registrada.
-- approved_by pode virar null depois (exclusão da conta do administrador), validated_at não.
alter table public.affiliations
  add constraint affiliations_manual_approval check (
    source = 'payment' or status not in ('active', 'suspended') or validated_at is not null
  );

-- Status "suspensa" e data de suspensão andam juntos.
alter table public.affiliations
  add constraint affiliations_suspension check ((status = 'suspended') = (suspended_at is not null));

alter table public.affiliations
  add constraint affiliations_review_in_period check (review_due_at is null or ends_at is null or review_due_at <= ends_at);

-- No máximo uma filiação do Instagram em vigor por pessoa (renovar = estender a mesma).
create unique index affiliations_one_instagram_per_user on public.affiliations (holder_user_id)
  where source = 'instagram' and status in ('active', 'suspended');

create index affiliations_review_idx on public.affiliations (review_due_at)
  where source = 'instagram' and status = 'active';

-- Ao aprovar, o gatilho exige que quem aprovou seja administrador da plataforma.
create or replace function public.affiliations_check_approver()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.source <> 'payment' and new.approved_by is not null
     and (tg_op = 'INSERT' or new.approved_by is distinct from old.approved_by) then
    if not exists (
      select 1 from public.platform_roles r
      where r.user_id = new.approved_by and r.role in ('centauri_admin', 'super_admin')
    ) then
      raise exception 'Só a administração Centauri aprova filiações manuais' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

create trigger affiliations_check_approver
before insert or update on public.affiliations
for each row execute function public.affiliations_check_approver();

revoke execute on function public.affiliations_check_approver() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Histórico das filiações (somente inserção)
-- ---------------------------------------------------------------------------

create table public.affiliation_history (
  id bigint generated always as identity primary key,
  affiliation_id uuid not null references public.affiliations (id) on delete restrict,
  event public.affiliation_event not null,
  actor_id uuid references auth.users (id) on delete set null,
  occurred_at timestamptz not null default now(),
  reason text check (char_length(reason) <= 500),
  details jsonb not null default '{}'::jsonb
);

create index affiliation_history_affiliation_idx on public.affiliation_history (affiliation_id, occurred_at desc);

create or replace function public.affiliation_history_is_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Exceção única: exclusão da conta de quem agiu zera actor_id (on delete set null).
  if tg_op = 'UPDATE' and new.actor_id is null
     and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then
    return new;
  end if;
  raise exception 'affiliation_history é somente inserção' using errcode = 'P0001';
end $$;

create trigger affiliation_history_no_update
before update or delete on public.affiliation_history
for each row execute function public.affiliation_history_is_append_only();

create trigger affiliation_history_no_truncate
before truncate on public.affiliation_history
for each statement execute function public.affiliation_history_is_append_only();

revoke execute on function public.affiliation_history_is_append_only() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Pedidos de vinculação do Instagram
-- ---------------------------------------------------------------------------

create table public.instagram_link_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Só o @ (sem senha, sem código de login). Regras de nome do Instagram: até 30 caracteres.
  instagram_username citext not null check (instagram_username ~ '^[a-z0-9._]{1,30}$'),
  -- Código que a pessoa manda por DM ao perfil do Clube, para provar que o @ é dela.
  verification_code text not null check (verification_code ~ '^CENT-[A-Z0-9]{4}$'),
  status public.link_request_status not null default 'pending',
  requested_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 500),
  affiliation_id uuid references public.affiliations (id) on delete set null,
  constraint instagram_link_requests_reviewed check (status in ('pending', 'cancelled') or reviewed_at is not null),
  constraint instagram_link_requests_approved check (status <> 'approved' or affiliation_id is not null)
);

create unique index instagram_link_requests_one_pending on public.instagram_link_requests (user_id)
  where status = 'pending';
create unique index instagram_link_requests_code_pending on public.instagram_link_requests (verification_code)
  where status = 'pending';
create index instagram_link_requests_queue_idx on public.instagram_link_requests (requested_at)
  where status = 'pending';
create index instagram_link_requests_username_idx on public.instagram_link_requests (instagram_username);

-- ---------------------------------------------------------------------------
-- Nível de acesso (público, cadastrado, apoiador). Os padrões mantêm o que existe hoje.
-- ---------------------------------------------------------------------------

alter table public.forums add column audience public.audience_level not null default 'registered';
alter table public.offerings add column audience public.audience_level not null default 'registered';
alter table public.content_items add column audience public.audience_level not null default 'registered';

-- Material complementar de um episódio do CentauriCast.
alter table public.materials
  add column content_item_id uuid references public.content_items (id) on delete set null;
create index materials_content_item_idx on public.materials (content_item_id) where content_item_id is not null;

-- ---------------------------------------------------------------------------
-- Consulta de apoiador no banco (para a conexão do servidor e políticas futuras).
-- Não é exposta à API pública: revelaria a situação de outras pessoas.
-- ---------------------------------------------------------------------------

create or replace function public.is_supporter(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.affiliations a
    join public.plans p on p.id = a.plan_id
    where a.holder_user_id = uid
      and a.status = 'active'
      and p.grants_supporter_area
      and a.starts_at <= now()
      and a.ends_at > now()
  );
$$;

revoke execute on function public.is_supporter(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS: tabelas novas fechadas para a API pública (toda leitura e escrita passa
-- pelo servidor, que aplica a camada de permissões).
-- ---------------------------------------------------------------------------

alter table public.affiliation_history enable row level security;
alter table public.instagram_link_requests enable row level security;
revoke all on public.affiliation_history, public.instagram_link_requests from anon, authenticated;
