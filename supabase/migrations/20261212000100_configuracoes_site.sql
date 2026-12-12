-- Regra comercial de 12/12/2026 (D-042): assinatura só individual pelo Instagram.
-- Configurações editáveis pela administração (link oficial de assinatura) e
-- perguntas frequentes das páginas públicas.
--
-- Nada é apagado.

-- ---------------------------------------------------------------------------
-- Configurações do site (chaves fixas; valor editado em /admin/apoiadores)
-- ---------------------------------------------------------------------------

create table public.site_settings (
  key text primary key check (key in ('instagram_subscribe_url', 'supporter_price_note')),
  value text not null check (char_length(value) <= 500),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  -- Links só https (o mesmo cuidado da variável INSTAGRAM_PROFILE_URL).
  constraint site_settings_url check (key <> 'instagram_subscribe_url' or value ~ '^https://[^\s]+$')
);

create trigger site_settings_set_updated_at
before update on public.site_settings
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Perguntas frequentes das páginas públicas
-- ---------------------------------------------------------------------------

create type public.faq_page as enum ('apoiador', 'planos', 'organizacoes');

create table public.site_faqs (
  id uuid primary key default gen_random_uuid(),
  page public.faq_page not null,
  question text not null check (char_length(question) between 5 and 200),
  answer text not null check (char_length(answer) between 5 and 2000),
  position int not null default 0 check (position between 0 and 999),
  published boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index site_faqs_page_idx on public.site_faqs (page, position) where published;

create trigger site_faqs_set_updated_at
before update on public.site_faqs
for each row execute function public.set_updated_at();

-- Perguntas iniciais, de acordo com as regras aprovadas (D-009, D-039, D-042).
-- A administração edita, despublica ou apaga em /admin/apoiadores.
insert into public.site_faqs (page, question, answer, position) values
  ('apoiador', 'Como me torno Membro Apoiador?',
   'Assine o Clube Centauri pelo recurso de assinaturas do Instagram, crie sua conta gratuita na Comunidade Centauri e informe o seu @. A equipe confere a assinatura e libera o acesso.', 10),
  ('apoiador', 'O pagamento é feito no site?',
   'Não. A cobrança é feita só pelo Instagram. A Comunidade Centauri não pede dados de cartão, PIX ou pagamento.', 20),
  ('apoiador', 'Por que preciso mandar um código por mensagem direta?',
   'O código mostra para a equipe que o @ informado é mesmo seu. Nunca pedimos sua senha do Instagram nem códigos de acesso.', 30),
  ('apoiador', 'Quanto tempo leva a liberação?',
   'A equipe confere os pedidos manualmente. Você recebe um aviso na plataforma assim que o acesso for liberado.', 40),
  ('apoiador', 'O que acontece se eu cancelar a assinatura no Instagram?',
   'A equipe confere as assinaturas todo mês. Sem assinatura ativa, o acesso às áreas exclusivas é suspenso, mas sua conta, seu perfil e seu histórico continuam guardados.', 50),
  ('planos', 'Preciso pagar para participar?',
   'Não. O plano Explorador é gratuito e dá acesso aos fóruns públicos, ao calendário astronômico, aos materiais gratuitos e às organizações das quais você participa.', 10),
  ('planos', 'Estudantes precisam assinar para participar do clube?',
   'Não. Participar de um clube ou escola da rede não exige assinatura. As atividades liberadas pela organização ficam abertas aos integrantes; só os conteúdos exclusivos dos Membros Apoiadores exigem a assinatura individual.', 20),
  ('planos', 'Clubes e escolas pagam para entrar na rede?',
   'Não. A entrada de organizações é feita por solicitação e aprovação da equipe Centauri, sem cobrança.', 30),
  ('planos', 'Menores de idade podem criar conta?',
   'Por enquanto as contas são só para maiores de 18 anos. As regras para estudantes menores estão em análise.', 40);

-- ---------------------------------------------------------------------------
-- RLS: tabelas novas fechadas para a API pública (toda leitura e escrita passa
-- pelo servidor, que aplica a camada de permissões).
-- ---------------------------------------------------------------------------

alter table public.site_settings enable row level security;
alter table public.site_faqs enable row level security;
revoke all on public.site_settings, public.site_faqs from anon, authenticated;
