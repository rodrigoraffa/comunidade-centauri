-- Curso ou evento com inscrição fora da plataforma (ex.: Hotmart), D-047.
-- Quando preenchido, a página mostra um botão para o link e a inscrição interna fica desligada.
alter table public.offerings
  add column external_url text
    check (external_url is null or (external_url ~ '^https://' and char_length(external_url) <= 500));

comment on column public.offerings.external_url is
  'Link de inscrição externa (https). Preenchido = inscrição só pelo link, sem inscrição na plataforma.';
