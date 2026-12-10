-- Categorias gamificadas dos clubes (D-037). Proposta aprovada pelo Rodrigo em
-- 10/12/2026: cinco categorias (Nebulosa, Protoestrela, Estrela, Gigante Azul,
-- Supernova) por pontos de atividade dos últimos 12 meses, recalculados todo dia.

-- Situação atual de cada organização (uma linha por organização).
create table public.organization_scores (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  points integer not null check (points >= 0),
  category text not null,
  breakdown jsonb not null,
  computed_at timestamptz not null default now()
);

-- Histórico de cada recálculo, para conferir e corrigir contagens. Não se altera
-- (só some junto com a organização, em cascata).
create table public.organization_score_history (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  points integer not null,
  category text not null,
  breakdown jsonb not null,
  computed_at timestamptz not null default now()
);
create index organization_score_history_org_idx on public.organization_score_history (organization_id, computed_at desc);

create or replace function public.organization_score_history_no_update()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Histórico de pontos é somente inserção' using errcode = 'P0001';
end;
$$;

create trigger organization_score_history_no_update
before update on public.organization_score_history
for each row execute function public.organization_score_history_no_update();

revoke execute on function public.organization_score_history_no_update() from public, anon, authenticated;

alter table public.organization_scores enable row level security;
alter table public.organization_score_history enable row level security;
revoke all on public.organization_scores, public.organization_score_history from anon, authenticated;
