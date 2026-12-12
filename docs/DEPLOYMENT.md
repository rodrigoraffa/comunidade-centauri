# Ambientes e publicação

| Ambiente | Onde | Dados | Observação |
| --- | --- | --- | --- |
| Desenvolvimento | Máquina local + Supabase local (CLI) | Fictícios | — |
| Homologação | Vercel Hobby (preview) + projeto Supabase Free | Fictícios; pagamentos em sandbox | Uso não comercial |
| Produção | A definir antes do beta | Reais | **Publicação só com aprovação expressa do Rodrigo** |

- Domínio ainda não escolhido: usar o endereço provisório do provedor; URLs vêm de variáveis de ambiente.
- Vercel Hobby não permite uso comercial: antes de cobrar usuários, migrar para Vercel Pro ou Cloudflare Workers (exige aprovação de custo).
- Supabase Free pausa projetos após 1 semana sem uso.

## Homologação: primeira configuração (quando o Rodrigo decidir)

Nada disso foi feito ainda. Criar contas e projetos fica com o Rodrigo.

1. **Supabase:** criar projeto Free na região São Paulo (`sa-east-1`).
   - Authentication > URL Configuration: *Site URL* = endereço provisório da Vercel; *Redirect URLs* = `<endereço>/**`.
   - Authentication > Providers > Email: confirmação de e-mail ligada; senha mínima 8 com letras e números.
   - Authentication > Multi-Factor: TOTP ligado (gratuito).
   - Aplicar as migrações: `npx supabase link --project-ref <ref>` e `npx supabase db push`.
2. **Vercel (Hobby):** importar o repositório e configurar as variáveis de `.env.example`. `DATABASE_URL` deve usar o *pooler* em modo transação (porta 6543). `ADMIN_REQUIRE_MFA=true`.
   - Fase 4: `SUPABASE_SECRET_KEY` (Supabase > Project Settings > API Keys, chave *secret*; nunca em variável `NEXT_PUBLIC_`), `CRON_SECRET` (texto aleatório de 32+ caracteres; a Vercel o envia ao cron), `BLOG_FEED_URL=https://www.clubecentauri.com.br/blog-feed.xml` e `PODCAST_FEED_URL=https://anchor.fm/s/f84e6800/podcast/rss`. Opcional: `BLOG_SITEMAP_URL` (sem valor, o arquivo do blog usa `/blog-posts-sitemap.xml` do mesmo site do feed).
   - Os baldes `materials` e `logos` são criados pelas migrações. O cron diário está em `vercel.json`. Sem `SUPABASE_SECRET_KEY`, o envio de logos fica desligado e o cadastro com logo mostra o aviso.
   - Fase 5: `PAYMENTS_PROVIDER` não tem mais efeito (D-042: sem cobrança no site, simulador desligado). A rotina diária das filiações (`/api/cron/filiacoes`) usa o mesmo `CRON_SECRET`. O balde `tickets` (anexos) é criado pela migração.
   - D-043: o balde privado `organization-requests` (arquivos das solicitações de organizações) é criado pela migração `20261212000200`. O link do formulário usa `NEXT_PUBLIC_SITE_URL`.
   - Membro Apoiador (D-039): `INSTAGRAM_PROFILE_URL` = link do perfil do Clube no Instagram, onde se assina (ex.: `https://www.instagram.com/<perfil>/`). Sem valor, a página `/apoiador` não mostra o botão "Assinar no Instagram". Desde a D-042 o link pode ser trocado em `/admin/paginas` (vale o do painel; a variável fica como valor inicial). `PAYMENTS_PROVIDER` é ignorada em todos os ambientes: o site não cobra nada (D-042). Para aprovar apoiadores, cadastre e aprove em `/admin/planos` um plano individual "Assinatura do Instagram", valor 0,00, com "Libera a área do Membro Apoiador" e "materiais exclusivos" marcados; os benefícios escritos nele aparecem em `/apoiador`. O link que o assinante recebe depois de pagar no Instagram é `<site>/apoiador/entrar`.
3. **Primeiro superadministrador:** cadastrar-se pelo site e rodar o `insert` em `platform_roles` do README no SQL Editor do Supabase. Depois disso, novos papéis são dados pelo painel (`/admin/usuarios`). Máximo de dois superadministradores (regra do banco).
4. **E-mail:** o envio embutido do Supabase tem limite baixo por hora e serve só para testes. Antes de convidar usuários, configurar SMTP próprio (Resend, pendente de aprovação).

## Deploy na Vercel: o que esperar

- O build não precisa de variáveis nem de banco (todas as páginas são renderizadas na requisição). Se o deploy falhar no build, é erro de código: ver o log em Vercel > Deployments.
- Sem as variáveis obrigatórias (`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `DATABASE_URL`), o deploy conclui mas as páginas mostram "Algo deu errado". Configure-as em Vercel > Project > Settings > Environment Variables, para *Production* e *Preview*, e faça *Redeploy*.
- As migrações precisam estar aplicadas no projeto Supabase (`npx supabase db push`) antes de abrir o site.
- PR com migração nova: aplicar a migração em produção logo antes de mesclar (a Vercel publica a main em cerca de 2 minutos). As migrações só acrescentam, então a versão anterior do site continua funcionando com o banco já migrado.

## Migrações

- Sempre por arquivo em `supabase/migrations` (nunca alterar o banco à mão).
- Ao criar migração, atualizar `src/lib/db/schema.ts`; o teste `tests/integration/schema.test.ts` acusa divergência.
