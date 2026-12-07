# Roadmap

| Fase | Escopo | Situação |
| --- | --- | --- |
| 1. Descoberta | Requisitos, arquitetura, modelo de dados, permissões, custos, riscos | Concluída (arquitetura aprovada em 07/12/2026) |
| 2. Fundação | Estrutura do projeto, autenticação, banco, permissões, layout, painel inicial, CI, testes básicos | Implementada, em revisão (PR da Fase 2) |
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

## Fase 2 — situação

Feito: projeto Next.js 16 + TypeScript estrito; migração inicial (perfis, consentimentos, papéis globais, organizações, participações, convites, auditoria) com RLS; camada de permissões com teste para cada linha da matriz; cadastro, confirmação de e-mail, login, recuperação de senha e 2FA; layout responsivo; painel inicial (indicadores, usuários com bloqueio e papéis, organizações, auditoria); CI.

Depende do Rodrigo:
1. Revisar e aprovar o PR da Fase 2 (e as decisões D-009 e D-012).
2. Criar o projeto Supabase Free (região São Paulo) para homologação, quando quiser testar fora da máquina local (ver `DEPLOYMENT.md`).

## Próximos passos (Fase 3)

Perfis completos, cadastro e páginas de escolas, clubes e grupos, convites e aprovação de participantes, fóruns, denúncias e moderação, notificações. Exige antes: política de moderação (pendência 2) e decisão sobre fóruns privados de grupos independentes.
