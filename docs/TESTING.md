# Plano de testes

| Tipo | Cobre | Ferramenta | Quando |
| --- | --- | --- | --- |
| Unitários | Regras de negócio, cálculo de acesso, validade de filiação, cálculos astronômicos vs. referências | Vitest | Cada alteração (CI) |
| Permissões | Cada linha de `USER_ROLES_PERMISSIONS.md`, permitido e negado | Vitest + banco de teste | Cada alteração (CI) |
| Integração | Banco, RLS, webhooks simulados, importação de feeds, e-mail | Vitest + Supabase local (`supabase start`) | Cada alteração (CI) |
| Fluxos principais | Cadastro, escola e clube, convite, fórum, download, contratação | Playwright | Cada PR (CI) |
| Interface e responsividade | Celular e computador, teclado, acessibilidade | Playwright + axe | Cada PR (CI) |
| Segurança | Dependências, segredos, cabeçalhos, upload malicioso | GitHub + testes próprios | Semanal e antes do beta |
| Pagamentos | Cobrança, pagamento, vencimento, renovação, estorno | Sandbox do provedor | Fase 5 |
| Backup | Restaurar dump em ambiente separado | Roteiro documentado | Trimestral |

## Registro de execuções

| Data | Escopo | Resultado | Observações |
| --- | --- | --- | --- |
| 07/12/2026 | Fase 2: unitários + matriz de permissões (`npm test`) | 249 aprovados | Matriz completa, permitido e negado |
| 07/12/2026 | Fase 2: integração com Supabase local (`npm run test:integration`) | 35 aprovados | Cadastro, limite de superadmins, auditoria somente inserção, hierarquia, RLS, painel |
| 07/12/2026 | Fase 2: fluxos no navegador (`npm run test:e2e`) | 9 aprovados | Cadastro, confirmação por e-mail, login, 2FA, painel, recuperação de senha, celular, axe sem violações graves |
| 12/12/2026 | D-042 PR 1: `npm test`, `npm run test:integration`, `npm run test:e2e` | 736 + 181 + 31 aprovados | Cenários obrigatórios 1 a 6 em `tests/integration/assinatura.test.ts`; RLS das tabelas novas; e2e de `/planos`, `/assinar` e `/filiacao` desligada |
| 12/12/2026 | D-043 PR 2: `npm test`, `npm run test:integration`, `npm run test:e2e` | 766 + 190 + 34 aprovados | Fluxo completo de solicitações em `tests/integration/solicitacoes.test.ts` (contato, limite, link, formulário, arquivos, painel, ajustes, aprovação, recusa, histórico); criação livre fechada; e2e de `/cadastrar-organizacao` e do formulário |
| 12/12/2026 | D-044 formulário em etapas: `npm test`, `npm run test:integration`, `npm run test:e2e` | 773 + 194 + 34 aprovados | Link liga a solicitação ao responsável; logo conferido; aprovação leva logo, site, redes, fundação e cidade à organização; e2e da missão em 5 etapas |
| 12/12/2026 | D-045 menores: `npm test`, `npm run test:integration`, `npm run test:e2e` | 797 + 210 + 36 aprovados | Chave desligada recusa menores (banco e site); idade mínima 16; cadastro, link, aprovação só pelo e-mail informado, recusa, retirada, perfil oculto, modo leitor; e2e do fluxo completo menor + responsável |
| 13/12/2026 | D-049 busca do site: `npm test`, `npm run test:integration`, `npm run test:e2e` | 859 + 254 + 38 aprovados | Visitante só vê o público; fóruns só com conta; exclusivo só para apoiador; privado de organização, oculto e apagado nunca aparecem; e2e do atalho "/", setas, Enter e página `/busca` |

## Onde ficam

- `src/**/*.test.ts`: unitários (ex.: `src/modules/permissions/policy.test.ts`, uma `row(...)` por linha da matriz).
- `tests/integration/`: banco real local; recusam rodar fora de `localhost`.
- `tests/e2e/`: Playwright; `PLAYWRIGHT_CHROME_PATH` permite usar um Chrome já instalado.
