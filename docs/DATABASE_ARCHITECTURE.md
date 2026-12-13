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

Detalhamento campo a campo é feito por migração, módulo a módulo.

## Implementado na Fase 2 (`supabase/migrations/20261207000100_fundacao.sql`)

| Tabela | Notas |
| --- | --- |
| `profiles` | id = `auth.users.id`; nome, município (IBGE, opcional), bio, status `active`/`blocked`. Criado por gatilho no cadastro |
| `consents` | Somente inserção na prática; declaração de maioridade, termos e privacidade com versão do documento |
| `platform_roles` | moderador, administrador Centauri, superadministrador; gatilho limita a 2 superadministradores |
| `organizations` | Tipo, organização-mãe (máx. 3 níveis, sem ciclos), slug único, visibilidade, exclusão lógica |
| `memberships` | Papel por organização e status (invited, pending, active, removed) |
| `invitations` | Guarda só o hash do token; uso na Fase 3 |
| `audit_log` | Somente inserção (gatilhos bloqueiam update/delete/truncate); exclusão de conta zera só o autor |

Não há data de nascimento: enquanto as regras para menores não forem aprovadas, o cadastro exige declaração de maioridade (D-009). `roles`/`role_permissions` do rascunho foram substituídos por enums + política em código, mais simples de testar.

## Implementado na Fase 3 (`supabase/migrations/20261207000200_comunidade.sql`)

| Tabela ou mudança | Notas |
| --- | --- |
| `organizations` | + `status` (pending/active/rejected), `inep_code` (único entre não recusadas), `area`, dados da análise |
| `memberships` | Uma linha por pessoa e organização (o papel muda na mesma linha) |
| `profiles` | + `posting_suspended_until` (suspensão), `profile_public` (perfil reservado por padrão) |
| `forum_categories` | 11 categorias iniciais |
| `forums` | Sem organização = público; com organização = interno, acesso da organização ou só de escolhidos |
| `forum_access_list` | Quem acessa fóruns internos restritos |
| `topics`, `posts` | Ocultação pela moderação (`hidden_at`, motivo) e exclusão lógica pelo autor |
| `reports` | Alvo (mensagem, tópico, organização), motivo, prioridade, prazo, situação; uma denúncia por pessoa e alvo |
| `moderation_actions` | Somente inserção; base da gradação de sanções |
| `notifications` | Notificações internas; link só para caminhos internos |

Todas as tabelas novas têm RLS ligada e nenhum acesso pela API pública; organizações pendentes ou recusadas não aparecem pela API.

## Implementado na Fase 4 (`supabase/migrations/20261207000300_conteudo.sql`)

| Tabela | Notas |
| --- | --- |
| `material_categories` | 11 áreas iniciais |
| `resource_categories` | Categorias dos recursos digitais (25) e dos conteúdos do Clube (4), por seção; migração `20261210000100_recursos_digitais.sql` (D-031) |
| `digital_resources` | Links externos curados da Biblioteca: título, instituição, resumo, link, nível, idiomas, formato, duração; ocultar e destacar |
| `materials` | Biblioteca e Makers (`kind`); acesso (público, cadastrados, filiados); situação (rascunho, em revisão, publicado, devolvido, arquivado); autoria e licença obrigatórias; vídeo só do YouTube |
| `material_files` | Caminho no balde privado, tipo da lista permitida, até 50 MB, SHA-256 |
| `content_items` | Itens do blog e do podcast; único por fonte e `guid`; ocultar, destacar, ajuste da administração preservado |
| `content_import_runs` | Histórico das importações |
| `calendar_events` | Eventos próprios da administração (o restante é calculado) |

Todas com RLS ligada e sem acesso pela API pública; o balde `materials` é privado.

## Implementado na Fase 5 (`supabase/migrations/20261208000100_filiacoes.sql`)

| Tabela | Notas |
| --- | --- |
| `plans` | Modalidade, preço em centavos, duração, benefícios, direitos (materiais exclusivos, fóruns privados), situação; aprovado não muda preço nem direitos (gatilho) |
| `affiliations` | Um período por linha; titular é pessoa (individual) ou organização (escola ou grupo); início e fim definidos na confirmação; renovação automática; avisos já enviados |
| `payments` | Cobrança no provedor (referência, PIX, link), vencimento, situação, número do comprovante |
| `payment_events` | Eventos do provedor (idempotência) |
| `tickets`, `ticket_messages`, `ticket_attachments` | Central de Suporte; número sequencial; notas internas; anexos no balde privado `tickets` |

Todas com RLS ligada e sem acesso pela API pública.

## Implementado na Fase 6 (`supabase/migrations/20261208000200_formacao.sql`)

| Tabela | Notas |
| --- | --- |
| `wizard_sessions` | Respostas e relatório do assistente, com a versão das regras; só a própria pessoa vê |
| `offerings` | Curso, oficina, palestra ou evento; formato, vagas, carga horária, presença mínima, preço e preço para filiados; oferta paga exige aprovação e o preço aprovado não muda (gatilho); `external_url` opcional para inscrição fora da plataforma (D-047); `cover_path` opcional com a capa 16:9 no bucket `logos` (D-048) |
| `offering_sessions`, `attendance` | Encontros e presença por inscrição |
| `registrations` | Uma inscrição ativa por pessoa e oferta; situação (aguardando pagamento, confirmada, cancelada) |
| `certificates` | Código público único, emissão e revogação com motivo |
| `payments` (alterada) | `affiliation_id` agora opcional e novo `registration_id`; exatamente um dos dois (`payments_one_purpose`) |
| `seal_criteria_versions`, `seal_criteria` | Versões de critérios com níveis, validade, limite de divergência, prazos de recurso e de nova tentativa; uma versão ativa por vez; aprovada não muda (gatilhos) |
| `seal_evaluators` | Avaliadores marcados pelo superadministrador |
| `seal_applications`, `seal_evidence`, `seal_attachments` | Pedido da escola (um em aberto por vez), evidências por critério, anexos no balde privado `seal` |
| `seal_reviews` | Uma avaliação por avaliador e pedido; etapas inicial, desempate e recurso; declaração de conflito |
| `seal_awards`, `seal_history` | Selo concedido com nível, validade e código público; histórico somente inserção |

Todas com RLS ligada e sem acesso pela API pública.

### Carteirinha de membro (D-036)

| Tabela | Notas |
| --- | --- |
| `profiles` (alterada) | + `full_name` (opcional, 3 a 120 caracteres, privado: a política `profiles_select_own` limita a leitura ao dono) e `card_organization_id` (organização mostrada na carteirinha; vira nulo se a organização for apagada) |

### Categorias dos clubes (D-037)

| Tabela | Notas |
| --- | --- |
| `organization_scores` | Uma linha por organização (exceto escolas): pontos, categoria, detalhamento por atividade e data do cálculo |
| `organization_score_history` | Um registro por cálculo diário; não aceita alteração (gatilho) e some em cascata com a organização |

Ambas com RLS ligada e sem acesso pela API pública.

### Membro Apoiador (D-039)

| Tabela | Notas |
| --- | --- |
| `plans` (alterada) | + `channel` (`internal`, `instagram`; plano do Instagram tem preço 0 no site) e `grants_supporter_area`; ambos congelados depois da aprovação |
| `affiliations` (alterada) | + `source` (`payment`, `instagram`, `manual`), `approved_by`, `validated_at`, `review_due_at`, `suspended_at`, `suspended_by`, `suspension_reason`; status `suspended`. Filiação manual ativa exige `validated_at`; aprovador precisa ser adm. Centauri ou superadm. (gatilho); uma filiação do Instagram em vigor por pessoa |
| `affiliation_history` | Linha do tempo de cada filiação (criada, aprovada, renovada, suspensa, reativada, vencida, cancelada); somente inserção |
| `instagram_link_requests` | @ do Instagram, código de verificação, situação e análise; um pedido pendente por pessoa; aprovado aponta para a filiação criada |
| `forums`, `offerings`, `content_items` (alteradas) | + `audience` (`public`, `registered`, `supporters`), padrão `registered` |
| `materials` (alterada) | + `content_item_id` (material complementar de episódio do CentauriCast) |

Função `is_supporter(uuid)` (security definer) só para a conexão do servidor. Tabelas novas com RLS ligada e sem acesso pela API pública.

### Solicitações de organizações (D-043)
Migração `20261212000200_solicitacoes_organizacoes.sql`.
- `organization_requests`: pedido de contato (nome, e-mail, mensagem, hash do IP), link do formulário (só hash e validade), identificação, responsável (dados pessoais visíveis só para a administração), atividades, análise (observações internas, pedido de ajustes, decisão, quem decidiu) e a organização criada. Situação: `awaiting_form`, `received`, `in_review`, `changes_requested`, `approved`, `rejected`. Restrições garantem campos obrigatórios após o envio e organização ligada na aprovação.
- `organization_request_files`: até 5 arquivos (PDF, PNG, JPEG, WebP; 10 MB) no bucket privado `organization-requests`.
- `organization_request_history`: somente inserção (gatilhos bloqueiam alteração, exclusão e truncate).
- RLS ligada e privilégios revogados de `anon` e `authenticated` nas três tabelas.
- D-044 (`20261212000300_formulario_organizacao.sql`): `organization_requests.logo_path` (logo no bucket `logos`) e, em `organizations`, `website`, `social_links`, `founded_on`, `city`, `state`, preenchidos na aprovação.

## Implementado na Defesa Planetária (`supabase/migrations/20261213000200_defesa_planetaria.sql`, D-046)
- 21 tabelas `asteroid_*`: configurações (linha única), campanhas, marcos do cronograma, equipes, participantes (único por campanha e conta), detecções e créditos, vídeos e progresso, plataformas, categorias, materiais e progresso, regras de XP, atividades, lançamentos de XP (só inserção, único por conta e origem), conquistas e desbloqueios, preferências de ranking, modelos e certificados.
- Gatilhos: equipe do participante precisa ser da mesma campanha; lançamentos de XP não podem ser alterados nem apagados.
- RLS ligado em todas, sem permissões para `anon` e `authenticated`; acesso só pelo servidor.
