# Registro de decisões

Cada decisão tem: contexto, problema, alternativas, solução, justificativa, impactos, data e situação de aprovação. Decisões pendentes não podem ser tratadas como aprovadas.

## Aprovadas

### D-001 — Arquitetura geral: Alternativa A
- **Data:** 07/12/2026 · **Situação:** aprovada pelo Rodrigo
- **Contexto:** Documento Mestre, seção 12, exige proposta comparando alternativas antes da Fase 2.
- **Problema:** escolher frontend, backend, banco, autenticação, armazenamento e hospedagem para uma equipe pequena.
- **Alternativas:** A) Next.js + TypeScript + PostgreSQL gerenciado (Supabase) + Vercel; B) Laravel + Filament + PostgreSQL em VPS; C) plataformas prontas integradas (Discourse, Moodle, WordPress).
- **Solução:** A, como monólito modular.
- **Justificativa:** sem servidor para manter; dados portáveis (PostgreSQL e S3); mesma linguagem no frontend e backend; o Rodrigo, que será o programador, já usa GitHub, Supabase e Vercel. C descartada por fragmentar permissões e dados de menores.
- **Impactos:** stack TypeScript; banco e arquivos na região São Paulo; dependência leve de Vercel e Supabase, mitigada por adaptadores.
- **Referência:** https://claude.ai/artifact/R5hxkzBYJA5r6JkqYYRkkt

### D-002 — Programador do projeto
- **Data:** 07/12/2026 · **Situação:** informada pelo Rodrigo
- **Decisão:** o Rodrigo será o programador responsável, com apoio do Claude.

### D-003 — Orçamento de infraestrutura: custo zero
- **Data:** 07/12/2026 · **Situação:** aprovada pelo Rodrigo
- **Decisão:** nenhum gasto de infraestrutura até a cobrança de filiações começar. Usar apenas planos gratuitos (Supabase Free, Vercel Hobby no desenvolvimento, Cloudflare R2 Free, Resend Free, Sentry Free, GitHub Free).
- **Impactos:** Vercel Hobby não permite uso comercial; antes de cobrar usuários será preciso migrar para Vercel Pro (US$ 20/mês) ou Cloudflare Workers. Supabase Free não tem backup: backup próprio via GitHub Actions. Mudar de plano exige nova aprovação.

### D-004 — Cobrança real só após CNPJ
- **Data:** 07/12/2026 · **Situação:** recomendação baseada em informação do Rodrigo (Clube em formalização, sem CNPJ). Confirmar.
- **Decisão proposta:** módulo de pagamentos desenvolvido em sandbox; cobrança real somente com CNPJ do Clube.

### D-005 — Repositório
- **Data:** 07/12/2026 · **Situação:** aprovada pelo Rodrigo
- **Decisão:** repositório privado `rodrigoraffa/comunidade-centauri`.

### Decisões do Documento Mestre
As decisões da seção 17.1 do Documento Mestre v1.0 estão aprovadas e valem integralmente.

## Pendentes (por prioridade)

| Prioridade | Pendência | Bloqueia | Recomendação |
| --- | --- | --- | --- |
| 2 | Provedor de e-mail | Fase 2 (login) | Resend, plano gratuito |
| 2 | Regras para menores | Entrada de estudantes | Beta só com maiores de 18; análise jurídica |
| 2 | Política de moderação | Fase 3 | Claude rascunha; equipe aprova |
| 3 | Publicação de materiais por usuários | Fase 4 | Revisão editorial obrigatória |
| 3 | Limites de armazenamento | Fase 4 | 50 MB por arquivo; vídeos via YouTube |
| 3 | Fontes de dados astronômicos | Fase 4 | Astronomy Engine (MIT), cálculo local |
| 4 | Provedor de pagamentos | Fase 5 | Asaas; alternativa Efí Bank |
| 4 | Preços e benefícios das modalidades | Fase 5 | Estudo de preços separado |
| 5 | Critérios, níveis e renovação do Selo | Fase 6 | Proposta separada; aprovação institucional |
| 5 | Domínio | Beta com escolas | .com.br após escolha do nome |
| 6 | WhatsApp oficial | Nada no beta | Adiar |
| — | Formalização e CNPJ do Clube | Cobrança real | — |
| — | Nota fiscal e compra por escolas públicas | Filiação institucional pública | Boleto, nota e proposta para empenho |
| — | Duração das filiações individual e de grupo | Fase 5 | — |
| — | Fóruns privados para grupos independentes filiados | Fase 3 | Confirmar |
