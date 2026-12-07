# Roadmap

| Fase | Escopo | Situação |
| --- | --- | --- |
| 1. Descoberta | Requisitos, arquitetura, modelo de dados, permissões, custos, riscos | Concluída (arquitetura aprovada em 07/12/2026) |
| 2. Fundação | Estrutura do projeto, autenticação, banco, permissões, layout, painel inicial, CI, testes básicos | Em andamento |
| 3. Comunidade | Perfis, organizações, clubes, grupos, participantes, fóruns, moderação, notificações | Não iniciada |
| 4. Conteúdo | Biblioteca, Makers, páginas públicas, blog, CentauriCast, calendário | Não iniciada |
| 5. Filiações | Planos, contratação, pagamentos (sandbox), validade, renovação, painel financeiro, chamados | Não iniciada |
| 6. Formação | Assistente de clubes, PDF, Selo, cursos, certificados | Não iniciada |
| 7. Beta | 5 a 10 escolas convidadas, feedback estruturado | Não iniciada |
| 8. Lançamento | Revisão de segurança, termos, liberação gradual | Não iniciada |

## Pontos de aprovação

- **G1** (antes da Fase 2): arquitetura, tecnologia, equipe e orçamento — aprovado em 07/12/2026.
- **G2** (antes da Fase 5 com cobrança real): provedor de pagamento, preços, benefícios, CNPJ.
- **G3** (antes do beta): domínio, termos de uso e política de privacidade revisados juridicamente.
- **G4** (antes do lançamento): resultados do beta aprovados e problemas críticos corrigidos.

## Próximos passos da Fase 2

1. Inicializar o projeto Next.js com TypeScript estrito, lint e formatação.
2. Configurar CI no GitHub Actions (lint, tipos, testes).
3. Criar projeto Supabase Free (região São Paulo) — pelo Rodrigo.
4. Migrações iniciais: users/profiles, organizations, memberships, invitations, roles, audit_log.
5. Autenticação (cadastro, login, recuperação de senha).
6. Camada de permissões com testes por papel.
7. Layout base responsivo e acessível; painel administrativo inicial.
