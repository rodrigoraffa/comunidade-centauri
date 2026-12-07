# Plano de testes

| Tipo | Cobre | Ferramenta | Quando |
| --- | --- | --- | --- |
| Unitários | Regras de negócio, cálculo de acesso, validade de filiação, cálculos astronômicos vs. referências | Vitest | Cada alteração (CI) |
| Permissões | Cada linha de `USER_ROLES_PERMISSIONS.md`, permitido e negado | Vitest + banco de teste | Cada alteração (CI) |
| Integração | Banco, webhooks simulados, importação de feeds, e-mail | Vitest + PostgreSQL em contêiner | Cada alteração (CI) |
| Fluxos principais | Cadastro, escola e clube, convite, fórum, download, contratação | Playwright | Antes de cada publicação |
| Interface e responsividade | Celular e computador, teclado, acessibilidade | Playwright + axe | Antes de cada publicação |
| Segurança | Dependências, segredos, cabeçalhos, upload malicioso | GitHub + testes próprios | Semanal e antes do beta |
| Pagamentos | Cobrança, pagamento, vencimento, renovação, estorno | Sandbox do provedor | Fase 5 |
| Backup | Restaurar dump em ambiente separado | Roteiro documentado | Trimestral |

## Registro de execuções

| Data | Escopo | Resultado | Observações |
| --- | --- | --- | --- |
| — | — | — | Ainda não há código |
