# CLAUDE.md — Comunidade Centauri

Instruções permanentes de trabalho para qualquer sessão do Claude neste repositório. Mantenha este arquivo atualizado.

## Contexto institucional

- **Projeto:** Comunidade Centauri, plataforma digital de integração, formação e desenvolvimento de clubes científicos, grupos de estudo e projetos educacionais.
- **Mantenedora:** Clube de Astronomia Centauri (em formalização, ainda sem CNPJ).
- **Responsável e programador:** Rodrigo (GitHub `rodrigoraffa`).
- **Referência principal:** Documento Mestre v1.0 (`docs/MASTER_PROJECT.md`).
- **Proposta de arquitetura da Fase 1:** https://claude.ai/artifact/R5hxkzBYJA5r6JkqYYRkkt
- **Idioma:** português do Brasil em código de interface, documentação e commits. Identificadores de código em inglês.

## Objetivo

Conectar escolas, professores, estudantes e grupos independentes; apoiar a criação de clubes científicos; oferecer biblioteca, Makers, calendário astronômico, cursos, Selo Centauri e filiações pagas como modelo de sustentabilidade.

## Decisões aprovadas (resumo; detalhes em `docs/DECISIONS.md`)

- Arquitetura: Alternativa A — monólito modular em Next.js + TypeScript, PostgreSQL no Supabase (região São Paulo), hospedagem Vercel. Aprovada em 07/12/2026.
- Orçamento: **custo zero** de infraestrutura até a cobrança de filiações começar. Usar apenas planos gratuitos.
- Assinatura paga só individual e pelo Instagram; o site não cobra nem simula pagamentos (D-042, 12/12/2026).
- Organizações entram só por solicitação aprovada pela administração; vínculo com organização não dá assinatura (D-043).
- Demais decisões aprovadas do Documento Mestre, seção 17.1.

## Restrições (não fazer sem aprovação expressa do Rodrigo)

- Contratar serviços ou gerar qualquer custo (inclusive sair de um plano gratuito).
- Publicar em produção.
- Definir preços, benefícios, critérios do Selo, domínio ou regras para menores.
- Transformar decisões pendentes em aprovadas (ver `docs/DECISIONS.md`, seção Pendentes).
- Alterar políticas de privacidade, tornar públicos dados restritos, migrar dados reais, excluir estruturas importantes, executar ações irreversíveis.

## Organização do código

Monólito modular. Cada módulo em `src/modules/<modulo>/` com suas regras, consultas, validações e testes. Módulos: `accounts`, `organizations`, `permissions`, `forums`, `moderation`, `library` (inclui Makers), `content`, `calendar`, `affiliations` (inclui pagamentos), `courses`, `wizard`, `seal`, `support`, `notifications`, `admin`, `audit`, `supporters` (Membro Apoiador, D-039), `site` (link de assinatura e perguntas frequentes, D-042), `organization-requests` (cadastro de organizações por solicitação, D-043), `minors` (contas de menores com aprovação do responsável, D-045, atrás da chave `minors_signup`), `planetary-defense` (Defesa Planetária: campanhas de busca por asteroides, treinamento, XP, conquistas e certificados, D-046; ver `docs/DEFESA_PLANETARIA.md`). Arquivos ficam no adaptador `src/adapters/storage`; feeds em `src/adapters/feeds`; pagamentos em `src/adapters/payments` (desligado: o site não cobra, D-042).

- Módulos conversam por funções exportadas em `index.ts`, nunca importando arquivos internos de outro módulo.
- Serviços externos (pagamento, e-mail, armazenamento, fontes de conteúdo) ficam atrás de adaptadores em `src/adapters/`.
- Domínio e URLs são configuração (variáveis de ambiente), nunca fixos no código.

## Padrões de qualidade

- TypeScript estrito. Validação de entrada com esquemas (Zod) em toda ação de servidor e rota.
- Migrações de banco versionadas em `supabase/migrations`; nunca alterar o banco à mão. Atualizar `src/lib/db/schema.ts` junto.
- Toda ação de servidor: validar entrada (Zod), carregar o ator (`getCurrentActor`/`requireAdmin`) e chamar `authorize` no serviço do módulo; mutações + auditoria na mesma transação.
- Componentes acessíveis: semântica, rótulos, contraste, teclado. Celular e computador com a mesma prioridade.

## Regras de segurança

- Toda autorização é verificada no servidor, por uma camada única de políticas (`src/modules/permissions`). A interface nunca é barreira de segurança.
- Nunca commitar segredos, tokens, senhas ou dados pessoais. Segredos só em variáveis de ambiente.
- Dados de menores: coleta mínima, perfis sempre ocultos, fotos só com autorização registrada. Cadastro de menores (D-045) programado e desligado (`platform_flags.minors_signup`); só ligar com aprovação do Rodrigo depois da revisão jurídica.
- Ações administrativas relevantes geram registro em `audit_log` (somente inserção).
- Uploads: lista de tipos permitidos, verificação de conteúdo, limite de tamanho, armazenamento privado com URLs assinadas.

## Comandos

`npm run lint`, `npm run typecheck`, `npm run format:check`, `npm test` (unitários), `npm run test:integration` e `npm run test:e2e` (precisam de `npx supabase start`). Next.js 16 tem APIs novas: consulte `node_modules/next/dist/docs/` antes de usar recursos do framework (ver AGENTS.md).

## Procedimentos de teste

Ver `docs/TESTING.md`. Toda linha da matriz de permissões (`docs/USER_ROLES_PERMISSIONS.md`) precisa de teste automático, inclusive para acessos negados.

## Definição de pronto

Uma tarefa só está concluída quando: código implementado; testes executados e resultados registrados; documentação atualizada; permissões verificadas; riscos documentados; nenhum erro crítico pendente.

## Documentação obrigatória

Atualizar no mesmo PR: `docs/DECISIONS.md` (decisões), `docs/CHANGELOG.md` (mudanças), e o documento do módulo afetado.
