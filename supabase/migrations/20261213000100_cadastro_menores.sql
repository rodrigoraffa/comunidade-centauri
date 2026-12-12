-- D-045: cadastro de menores com aprovação do responsável (atrás de chave desligada).
--
-- Enquanto public.platform_flags.minors_signup estiver desligada (padrão), nada muda:
-- o gatilho handle_new_user recusa cadastro de menor e o site mostra só o cadastro 18+.
-- A chave só deve ser ligada depois da revisão jurídica dos textos.

-- Conta de menor criada e ainda sem aprovação do responsável (ou com a aprovação retirada).
-- O valor novo só é usado dentro de funções (avaliadas depois do commit).
alter type public.account_status add value if not exists 'pending_guardian';

-- ---------------------------------------------------------------------------
-- Chaves de funcionalidade (ligadas só pelo superadministrador, via SQL)
-- ---------------------------------------------------------------------------

create table public.platform_flags (
  key text primary key check (key in ('minors_signup')),
  enabled boolean not null default false,
  -- Idade mínima aceita no cadastro de menores (Rodrigo, 12/12/2026: a partir de 16 anos
  -- até a revisão jurídica; baixar só com a aprovação dele).
  min_age smallint check (min_age between 0 and 17),
  updated_at timestamptz not null default now()
);

create trigger platform_flags_set_updated_at
before update on public.platform_flags
for each row execute function public.set_updated_at();

insert into public.platform_flags (key, enabled, min_age) values ('minors_signup', false, 16);

alter table public.platform_flags enable row level security;
revoke all on public.platform_flags from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Contas de menores e aprovação do responsável
-- ---------------------------------------------------------------------------

create type public.guardian_consent_status as enum ('pending', 'approved', 'declined', 'revoked');

create table public.minor_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Usada só para calcular a faixa de idade (criança < 12, adolescente 12-17).
  birth_date date not null check (birth_date > date '1900-01-01'),
  guardian_email citext not null check (char_length(guardian_email) <= 254),
  consent_status public.guardian_consent_status not null default 'pending',
  -- Link enviado ao responsável: o banco guarda só o hash; vale 30 dias.
  token_hash text unique,
  token_expires_at timestamptz,
  guardian_user_id uuid references auth.users (id) on delete set null,
  guardian_name text check (char_length(guardian_name) between 3 and 120),
  guardian_relationship text check (
    guardian_relationship in ('mother', 'father', 'tutor', 'legal_guardian', 'other_legal')
  ),
  consent_version text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint minor_accounts_guardian_not_self check (guardian_user_id is null or guardian_user_id <> user_id),
  constraint minor_accounts_approved_complete check (
    consent_status <> 'approved'
    or (guardian_user_id is not null and guardian_name is not null and guardian_relationship is not null
        and consent_version is not null and decided_at is not null)
  )
);

create index minor_accounts_guardian_idx on public.minor_accounts (guardian_user_id);

create trigger minor_accounts_set_updated_at
before update on public.minor_accounts
for each row execute function public.set_updated_at();

alter table public.minor_accounts enable row level security;
revoke all on public.minor_accounts from anon, authenticated;

-- Novos tipos de registro em consents (somente inserção): a aprovação do responsável
-- fica registrada na conta do menor, com a versão do texto aprovado.
alter table public.consents drop constraint if exists consents_kind_check;
alter table public.consents add constraint consents_kind_check check (
  kind in ('age_18_plus_declaration', 'terms_of_use', 'privacy_policy', 'minor_birth_date_declaration', 'guardian_consent')
);

-- Perfil de menor nunca fica visível (ECA Digital, art. 7º: padrão mais protetivo).
create or replace function public.enforce_minor_profile_private()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.profile_public
     and exists (
       select 1 from public.minor_accounts m
       where m.user_id = new.id and m.birth_date > (current_date - interval '18 years')::date
     ) then
    raise exception 'Perfil de menor de idade fica sempre oculto' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger profiles_minor_private
before insert or update of profile_public on public.profiles
for each row execute function public.enforce_minor_profile_private();

-- ---------------------------------------------------------------------------
-- Cadastro: maiores por declaração (D-009) ou menores com chave ligada (D-045)
-- ---------------------------------------------------------------------------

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
  birth_text text := nullif(btrim(coalesce(meta ->> 'minor_birth_date', '')), '');
  guardian text := lower(btrim(coalesce(meta ->> 'guardian_email', '')));
  birth date;
begin
  if char_length(name) < 2 then
    raise exception 'Cadastro exige nome de exibição' using errcode = 'P0001';
  end if;
  if terms_version = '' then
    raise exception 'Cadastro exige aceite dos termos' using errcode = 'P0001';
  end if;

  if birth_text is not null then
    if not coalesce((select f.enabled from public.platform_flags f where f.key = 'minors_signup'), false) then
      raise exception 'Cadastro de menores ainda não está aberto' using errcode = 'P0001';
    end if;
    if birth_text !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Data de nascimento inválida' using errcode = 'P0001';
    end if;
    birth := birth_text::date;
    if birth > current_date or birth <= (current_date - interval '18 years')::date then
      raise exception 'Data de nascimento fora da faixa de menores' using errcode = 'P0001';
    end if;
    if birth > (current_date - make_interval(years => coalesce(
         (select f.min_age from public.platform_flags f where f.key = 'minors_signup'), 18)))::date then
      raise exception 'Idade abaixo da mínima aceita no cadastro' using errcode = 'P0001';
    end if;
    if guardian !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or guardian = lower(coalesce(new.email, '')) then
      raise exception 'Cadastro de menor exige e-mail do responsável diferente do próprio' using errcode = 'P0001';
    end if;

    insert into public.profiles (id, display_name, status)
    values (new.id, left(name, 80), 'pending_guardian');

    insert into public.minor_accounts (user_id, birth_date, guardian_email)
    values (new.id, birth, guardian);

    insert into public.consents (user_id, kind, document_version, granted)
    values
      (new.id, 'minor_birth_date_declaration', terms_version, true),
      (new.id, 'terms_of_use', terms_version, true),
      (new.id, 'privacy_policy', terms_version, true);
    return new;
  end if;

  if coalesce(meta ->> 'age_18_plus_declaration', 'false') <> 'true' then
    raise exception 'Cadastro exige declaração de maioridade' using errcode = 'P0001';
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
