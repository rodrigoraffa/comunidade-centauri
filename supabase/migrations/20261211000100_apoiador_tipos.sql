-- Membro Apoiador (D-039), pedido do Rodrigo em 11/12/2026 — tipos.
-- Em arquivo próprio: um valor novo de enum só pode ser usado depois que esta
-- transação terminar (colunas, regras e tabelas estão na migração seguinte).

-- Filiação suspensa manualmente pela administração (perde o acesso na hora).
alter type public.affiliation_status add value if not exists 'suspended';

-- Canal de venda do plano: no site (provedor de pagamento) ou no Instagram.
create type public.plan_channel as enum ('internal', 'instagram');

-- Origem de cada período de filiação.
create type public.affiliation_source as enum ('payment', 'instagram', 'manual');

-- Nível de acesso de conteúdos, fóruns, cursos e notícias.
create type public.audience_level as enum ('public', 'registered', 'supporters');

-- Pedidos de vinculação da assinatura do Instagram.
create type public.link_request_status as enum ('pending', 'approved', 'rejected', 'cancelled');

-- Linha do tempo de cada filiação.
create type public.affiliation_event as enum (
  'created', 'approved', 'renewed', 'suspended', 'reactivated', 'expired', 'cancelled'
);
