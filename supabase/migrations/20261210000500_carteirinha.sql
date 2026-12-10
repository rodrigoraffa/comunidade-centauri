-- Página do membro e carteirinha virtual (D-036). Pedido do Rodrigo em 10/12/2026.
-- O nome completo é opcional e privado: só a própria pessoa e o servidor o leem
-- (a política profiles_select_own já limita a leitura pela API ao dono).
-- A carteirinha mostra uma organização escolhida pela pessoa entre as que ela
-- participa; se a participação acabar, o servidor volta a escolher sozinho.

alter table public.profiles
  add column full_name text
    check (full_name is null or char_length(full_name) between 3 and 120),
  add column card_organization_id uuid
    references public.organizations (id) on delete set null;
