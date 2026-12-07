# Arquitetura técnica

Aprovada em 07/12/2026 (D-001). Proposta completa com alternativas: https://claude.ai/artifact/R5hxkzBYJA5r6JkqYYRkkt

## Visão geral

Monólito modular em Next.js (App Router, TypeScript). Um único deploy, módulos isolados por pasta e interface pública.

| Camada | Tecnologia | Observação |
| --- | --- | --- |
| Frontend | Next.js, React, TypeScript | Renderização no servidor para páginas públicas (SEO) |
| Backend | Server Actions e Route Handlers do Next.js | Camada de serviços por módulo |
| Banco | PostgreSQL (Supabase, região São Paulo) | Drizzle para consultas; migrações SQL do Supabase CLI |
| Autenticação | Supabase Auth | Sessões em cookie seguro; 2FA para administradores |
| Autorização | Camada própria de políticas no servidor | RLS do Postgres como defesa adicional, não principal |
| Arquivos | Supabase Storage (privado, URLs assinadas); Cloudflare R2 para arquivos grandes e backups | Vídeos no YouTube |
| E-mail | Resend (pendente de aprovação) | Atrás de adaptador |
| Pagamentos | Asaas (pendente) | Sandbox até o CNPJ |
| Tarefas agendadas | Vercel Cron / GitHub Actions | Importação de feeds, lembretes, backups |
| Monitoramento | Sentry Free, monitor de disponibilidade gratuito | |
| CI | GitHub Actions | Lint, tipos, testes |

## Princípios

1. Autorização sempre no servidor.
2. Serviços externos atrás de adaptadores substituíveis.
3. Domínio e URLs por variável de ambiente.
4. Dados na região São Paulo.
5. Três ambientes: desenvolvimento, homologação, produção (produção só com aprovação).

## Estrutura de pastas (Fase 2)

```text
src/
  app/                    # rotas: públicas, (auth), conta, admin
  proxy.ts                # renova a sessão do Supabase (Next 16 chama middleware de "proxy")
  components/             # layout e formulários acessíveis
  modules/
    permissions/          # política de acesso (pura, testada pela matriz)
    accounts/             # ator da sessão, perfil, esquemas de cadastro/login
    organizations/        # hierarquia
    audit/                # audit_log
    admin/                # serviços do painel
  adapters/supabase/      # cliente de autenticação do servidor
  lib/                    # db (Drizzle), env, erros, validação
supabase/migrations/      # fonte da verdade do banco
tests/integration/        # banco local
tests/e2e/                # Playwright
```

## Versões

Next.js 16.5, React 19.3, TypeScript 5, Tailwind CSS 4, Drizzle 0.45, Zod 4, `@supabase/ssr` 0.12, Vitest 5, Playwright 1.65. Next 16: `middleware` virou `proxy.ts`; `cacheComponents` desligado (D-008).
