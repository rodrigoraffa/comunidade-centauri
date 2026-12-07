# Arquitetura técnica

Aprovada em 07/12/2026 (D-001). Proposta completa com alternativas: https://claude.ai/artifact/R5hxkzBYJA5r6JkqYYRkkt

## Visão geral

Monólito modular em Next.js (App Router, TypeScript). Um único deploy, módulos isolados por pasta e interface pública.

| Camada | Tecnologia | Observação |
| --- | --- | --- |
| Frontend | Next.js, React, TypeScript | Renderização no servidor para páginas públicas (SEO) |
| Backend | Server Actions e Route Handlers do Next.js | Camada de serviços por módulo |
| Banco | PostgreSQL (Supabase, região São Paulo) | ORM Drizzle, migrações versionadas |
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

## Estrutura de pastas planejada

```text
src/
  app/                 # rotas Next.js (públicas, área logada, painel admin)
  modules/<modulo>/    # regras, consultas, validações, testes de cada módulo
  adapters/            # pagamento, e-mail, armazenamento, fontes de conteúdo
  lib/                 # utilidades compartilhadas
supabase/migrations/   # migrações do banco
tests/                 # testes de integração e ponta a ponta
docs/
```
