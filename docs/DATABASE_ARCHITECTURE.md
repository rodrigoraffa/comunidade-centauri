# Arquitetura do banco de dados (rascunho)

PostgreSQL. Decisão central: **uma única tabela `organizations`** para escolas, clubes, grupos independentes, equipes e grupos de estudo, diferenciadas por `type` e ligadas por `parent_id` (clube → escola). Participação, convites, papéis, filiação, fóruns privados e páginas públicas funcionam igual para todos os tipos.

| Módulo | Tabelas | Notas |
| --- | --- | --- |
| Contas | `users`, `profiles`, `consents` | Município por código IBGE; data de nascimento só para identificar menores |
| Organizações | `organizations`, `memberships`, `invitations`, `projects`, `achievements`, `org_posts` | `memberships.status`: invited, pending, active, removed |
| Permissões | `roles`, `role_permissions`, `platform_roles` | Papéis por organização separados dos globais |
| Filiações | `plans`, `affiliations`, `payments`, `payment_events` | Titular polimórfico (usuário ou organização); preços versionados, nunca editados |
| Biblioteca e Makers | `materials`, `files`, `submissions`, `categories` | Nível de acesso, licença e autoria obrigatórios |
| Comunidade | `forums`, `topics`, `posts`, `reports`, `moderation_actions` | Exclusão lógica |
| Conteúdo | `content_sources`, `content_items` | Dedupe por `guid` da fonte |
| Calendário | `astro_events`, `astro_local_cache` | Cache por município |
| Cursos e eventos | `offerings`, `registrations`, `attendance`, `certificates` | Código público de validação |
| Selo | `seal_applications`, `seal_criteria`, `seal_evidence`, `seal_reviews`, `seal_awards` | Só escolas com filiação ativa |
| Assistente | `wizard_sessions` | Guarda versão das regras |
| Suporte | `tickets`, `ticket_messages` | Protocolo único |
| Notificações | `notifications`, `notification_preferences` | Essenciais não podem ser desligadas |
| Auditoria | `audit_log` | Somente inserção |

## Justificativas

- Acesso a conteúdo é **calculado** (nível do material × filiações ativas do usuário e de suas organizações), não armazenado. Vencida a filiação, o acesso cai sem rotina extra.
- Eventos brutos de pagamento são guardados para conciliação e reprocessamento.
- Exclusão lógica em fóruns e organizações preserva histórico; exclusão definitiva de dados pessoais segue a política de retenção.

Detalhamento campo a campo será feito por migração, módulo a módulo, a partir da Fase 2.
