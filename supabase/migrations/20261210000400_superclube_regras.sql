-- Regras do Superclube (D-034): fica no topo da hierarquia (sem organização-mãe)
-- e só pode existir um. Quem atribui é o superadministrador, pelo painel.

alter table public.organizations drop constraint organizations_parent_by_type;
alter table public.organizations add constraint organizations_parent_by_type check (
  (type in ('school', 'independent_group', 'superclub') and parent_id is null)
  or type in ('club', 'team', 'study_group')
);

create unique index organizations_single_superclub
  on public.organizations ((true))
  where type = 'superclub' and deleted_at is null;
