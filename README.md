# Comunidade Centauri

Plataforma do Clube de Astronomia Centauri para criar, organizar e fortalecer clubes científicos, grupos de estudo e projetos educacionais no Brasil.

> Status: **Fase 2 — fundação tecnológica** (cadastro, login, 2FA, permissões, painel inicial). Nada publicado em produção.

## Rodar na sua máquina

Requisitos: Node.js 22, Docker (para o Supabase local).

```bash
npm install
npx supabase start            # sobe Postgres, Auth e Mailpit locais e aplica as migrações
cp .env.example .env.local    # preencha NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY com o valor de `npx supabase status`
npm run dev                   # http://localhost:3000
```

E-mails de confirmação e recuperação chegam no Mailpit: http://127.0.0.1:54324

Para virar superadministrador local, cadastre-se e rode no SQL (Studio em http://127.0.0.1:54323):

```sql
insert into public.platform_roles (user_id, role)
select id, 'super_admin' from auth.users where email = 'seu-email@exemplo.com';
```

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run lint` / `npm run typecheck` / `npm run format:check` | Qualidade |
| `npm test` | Testes unitários (inclui a matriz de permissões) |
| `npm run test:integration` | Testes com o banco (precisa do Supabase local) |
| `npm run test:e2e` | Fluxos no navegador (precisa do Supabase local e `.env.local`) |
| `npx supabase db reset` | Recria o banco local a partir das migrações |


## Documentação

| Documento | Conteúdo |
| --- | --- |
| [CLAUDE.md](CLAUDE.md) | Regras permanentes de trabalho |
| [docs/MASTER_PROJECT.md](docs/MASTER_PROJECT.md) | Documento Mestre v1.0 |
| [docs/TECHNICAL_ARCHITECTURE.md](docs/TECHNICAL_ARCHITECTURE.md) | Arquitetura aprovada |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decisões aprovadas e pendentes |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Fases e pontos de aprovação |
| [docs/DATABASE_ARCHITECTURE.md](docs/DATABASE_ARCHITECTURE.md) | Modelo de dados |
| [docs/USER_ROLES_PERMISSIONS.md](docs/USER_ROLES_PERMISSIONS.md) | Papéis e matriz de permissões |
| [docs/SECURITY_PRIVACY_LGPD.md](docs/SECURITY_PRIVACY_LGPD.md) | Segurança, privacidade e LGPD |
| [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) | Integrações externas |
| [docs/TESTING.md](docs/TESTING.md) | Plano de testes |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Ambientes e publicação |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | Histórico de mudanças |

## Tecnologias aprovadas

Next.js (TypeScript), PostgreSQL no Supabase (região São Paulo), Vercel, GitHub. Planos gratuitos até haver receita.
