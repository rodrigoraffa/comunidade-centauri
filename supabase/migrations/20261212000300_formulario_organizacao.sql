-- Formulário de organização em etapas e com logo (D-044). Continua só pelo link
-- enviado pelo Clube (escolha do Rodrigo, 12/12/2026); a aprovação continua manual.
-- Na aprovação, logo, site, redes sociais, data de fundação e cidade passam para
-- a página pública da organização.

alter table public.organization_requests
  add column logo_path text check (logo_path is null or char_length(logo_path) <= 200);

alter table public.organizations
  add column website text check (website is null or (char_length(website) <= 300 and website ~ '^https?://')),
  add column social_links text check (char_length(social_links) <= 500),
  add column founded_on date,
  add column city text check (char_length(city) <= 120),
  add column state char(2) check (state in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR',
                                            'PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'));
