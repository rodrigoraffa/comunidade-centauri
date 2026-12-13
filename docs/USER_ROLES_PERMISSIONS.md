# Papéis e permissões

Papéis de organização (administrador de grupo, coordenador de clube, administrador institucional, professor) valem só na organização e nas suas filhas. Papéis globais (moderador, administrador Centauri, superadministrador) valem na plataforma.

## Acesso sem login (D-040, substitui D-035)

Quem não entrou na conta abre: início, Sobre (`/sobre`), Membro Apoiador (`/apoiador`, `/apoiador/entrar`), organizações e páginas de clubes, cursos e eventos (vitrine e página), blog, catálogo e página dos materiais da Biblioteca (baixar exige conta), calendário astronômico (mês atual e seguinte; o resto é do Membro Apoiador), passagem da ISS (`/iss`), telas de entrar, criar conta e recuperar senha, termos de uso, política de privacidade e política de moderação. Todas as outras páginas mandam para `/entrar` e voltam à página pedida depois do login. A lista fica em `src/modules/permissions/public-paths.ts` e é aplicada no servidor pelo `src/proxy.ts`, antes da matriz abaixo. Por isso, na coluna "Visitante", um **S** só vale nessas páginas abertas.

Dados próprios (perfil, nome completo e carteirinha em `/conta` e `/conta/carteirinha`) só são vistos e alterados pela própria pessoa; a carteirinha só pode mostrar organizações das quais ela participa (D-036).

Legenda: **S** sim · **P** só na própria organização · **F** só com filiação ativa que dê direito · **—** não.

| Ação | Visitante | Cadastrado | Adm. grupo | Coord. clube | Adm. institucional | Professor | Moderador | Adm. Centauri | Superadm. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ver páginas públicas | S | S | S | S | S | S | S | S | S |
| Ler fóruns públicos | S | S | S | S | S | S | S | S | S |
| Publicar em fóruns públicos | — | S | S | S | S | S | S | S | S |
| Criar grupo independente (direto, D-043) | — | — | — | — | — | — | — | S | S |
| Pedir entrada em grupo | — | S | S | S | S | S | S | S | S |
| Aprovar ou remover participantes | — | — | P | P | P | — | — | S | S |
| Editar página, projetos, conquistas | — | — | P | P | P | P (projetos) | — | S | S |
| Criar clube vinculado à escola | — | — | — | — | P | — | — | S | S |
| Criar fórum privado | — | — | P + F | — | P + F | — | — | S | S |
| Baixar material exclusivo | — | F | F | F | F | F | F | S | S |
| Submeter material à biblioteca | — | — | — | S | S | S | — | S | S |
| Aprovar material da biblioteca | — | — | — | — | — | — | — | S | S |
| Ver filiação e pagamentos | — | próprios | P | — | P | — | — | S | S |
| Contratar ou renovar filiação | — | individual | P (grupo) | — | P (institucional) | — | — | S | S |
| Solicitar avaliação do Selo | — | — | — | — | P + F | — | — | — | — |
| Avaliar Selo | — | — | — | — | — | — | — | avaliador designado | S |
| Ocultar post, analisar denúncia | — | — | P (fórum próprio) | — | P (fórum próprio) | — | S | S | S |
| Bloquear usuário | — | — | — | — | — | — | propor | S | S |
| Gerenciar planos e preços | — | — | — | — | — | — | — | S (com aprovação) | S |
| Papéis globais, integrações, configurações | — | — | — | — | — | — | — | — | S |
| Ler auditoria | — | — | — | — | — | — | — | parcial | S |
| Chamados | — | próprios | próprios | próprios | próprios | próprios | próprios | todos | todos |

Regras adicionais: avaliador do Selo não avalia escola da qual participa; no máximo dois superadministradores; toda ação das três últimas colunas entra na auditoria. Cada linha desta matriz deve ter teste automático (permitido e negado).

## Implementação

- Código: `src/modules/permissions/policy.ts` (`decide`, `can`, `authorize`). Cada linha da tabela é uma ação; testes em `policy.test.ts`.
- "P" vale para a organização e as organizações abaixo dela (ex.: administrador institucional da escola vale nos clubes da escola). Só participações com status `active` contam.
- "F" depende de filiação ativa (Fase 5). Até lá, ninguém além da administração tem o direito.
- Conta bloqueada só lê conteúdo público.
- Ações fora da matriz, criadas para o painel: `admin.panel.access` e `users.list` (administrador Centauri e superadministrador).
- "Gerenciar planos e preços" para administrador Centauri devolve `requiresApproval`: a mudança precisará de aprovação registrada (Fase 5).
- "Ler auditoria parcial": administrador Centauri não vê registros marcados como restritos (mudanças de papéis globais).
- "Editar página" inclui enviar, trocar e remover o logo da organização (D-033).
- "Criar fórum privado": administrador de grupo só em grupo independente, administrador institucional só em escola; os dois exigem filiação ativa da organização (D-013).

## Ações da Fase 3 (fora da matriz original)

| Ação | Quem pode |
| --- | --- |
| `school.request` — cadastrar escola direto (D-043) | Adm. Centauri, superadm. |
| `organization.review` — aprovar ou recusar escola | Adm. Centauri, superadm. |
| `organization.superclub.assign` — tornar um grupo independente o Superclube, ou desfazer (D-034) | Superadm. |
| `organization.members.view` — ver lista de participantes | Participantes ativos da organização (ou de organização acima), adm. Centauri |
| `forum.public.create` — criar fórum público | Adm. Centauri, superadm. |
| `forum.private.read` / `forum.private.post` — ler e publicar em fórum interno | Moderação da plataforma; gestores da organização; participantes ativos (todos, ou só os escolhidos quando o fórum é restrito). Publicar exige não estar suspenso |
| `report.create` — denunciar | Cadastrado (só o que consegue ver; não o próprio conteúdo) |
| `moderation.queue` — fila de denúncias | Moderador, adm. Centauri, superadm. (tudo); adm. de grupo e adm. institucional (fóruns internos da própria organização) |
| `user.warn` — advertência formal | Moderador, adm. Centauri, superadm. |
| `user.suspend` — suspensão de publicar por 7 dias | Adm. Centauri, superadm. |

Suspensão de publicar também nega "Publicar em fóruns públicos". Quem é autor ou denunciante não decide o caso. Todas têm teste em `policy.test.ts` e nos testes de integração (`tests/integration/comunidade.test.ts`).

## Ações da Fase 4

| Ação | Quem pode |
| --- | --- |
| `material.download` — baixar arquivo de material | Público: qualquer pessoa. Cadastrados: quem está logado. Filiados: segue "Baixar material exclusivo" |
| `material.submit` / `material.approve` | Conforme a matriz; quem enviou edita só em rascunho ou devolvido e não revisa o próprio envio. Revisar exige a conta administrativa com 2FA |
| `content.manage` — importar e organizar blog e podcast | Adm. Centauri, superadm. |
| `calendar.manage` — eventos próprios do calendário | Adm. Centauri, superadm. |

Testes em `policy.test.ts` ("matriz de permissões — Fase 4"), `tests/integration/biblioteca.test.ts` e `tests/e2e/conteudo.spec.ts`.

## Ações da Fase 5

| Ação | Quem pode |
| --- | --- |
| `affiliation.view` / `affiliation.purchase` | Conforme a matriz ("Ver filiação e pagamentos", "Contratar ou renovar filiação"). Escola precisa estar aprovada |
| `plans.manage` — cadastrar e editar planos em rascunho | Adm. Centauri (exige aprovação), superadm. |
| `plans.approve` — pôr à venda, devolver, encerrar | Superadm. |
| `finance.view` — painel financeiro e relatório | Adm. Centauri, superadm. |
| `finance.refund` — reembolsar | Superadm. |
| `ticket.create` — abrir chamado | Cadastrado (inclusive conta bloqueada, para recurso) |
| `ticket.view` | Quem abriu; adm. Centauri e superadm. (todos) |
| `ticket.manage` — responder como equipe, notas internas, situação, responsável | Adm. Centauri, superadm. |

"F" da matriz agora é real: depende de filiação ativa cujo plano dê o direito. Testes em `policy.test.ts` ("matriz de permissões — Fase 5"), `tests/integration/filiacoes.test.ts`, `tests/integration/suporte.test.ts` e `tests/e2e/filiacoes.spec.ts`.

## Ações da Fase 6

| Ação | Quem pode |
| --- | --- |
| `wizard.use` — usar o assistente de criação de clubes | Cadastrado (cada pessoa vê só os próprios relatórios) |
| `courses.manage` — cadastrar ofertas, encontros, presença, certificados | Adm. Centauri, superadm. |
| `courses.approve` — aprovar preço de oferta paga | Superadm. |
| `course.register` — inscrever-se | Cadastrado |
| `seal.request` — pedir o Selo | Adm. institucional de escola com filiação institucional ativa |
| `seal.application.view` — ver pedido do Selo | Adm. institucional da escola; adm. Centauri, superadm.; avaliador designado (só depois de declarar ausência de conflito) |
| `seal.evaluate` — avaliar pedido | Adm. Centauri marcado como avaliador, ou superadm., designado para o pedido e sem conflito (não participa nem participou da escola nos últimos 2 anos) |
| `seal.manage` — conferir pedidos, designar avaliadores, decidir, recurso | Adm. Centauri, superadm. (avaliador com avaliação pendente não decide o mesmo pedido) |
| `seal.criteria.manage` — montar versão de critérios | Adm. Centauri (exige aprovação), superadm. |
| `seal.criteria.approve` — aprovar versão de critérios | Superadm. |
| `seal.evaluators.manage` — marcar avaliadores | Superadm. (só pode marcar administradores Centauri) |

Testes em `policy.test.ts` ("matriz de permissões — Fase 6"), `tests/integration/formacao.test.ts` e `tests/e2e/formacao.spec.ts`.

## Membro Apoiador (D-039)

Níveis: visitante (sem sessão), conta gratuita (cadastrado), Membro Apoiador (direito `supporter`, calculado de filiação individual ativa e dentro da validade de plano com área do apoiador; suspensa ou vencida não conta) e administrador (papel de plataforma). Ninguém altera o próprio nível: só `supporters.manage` aprova, renova ou suspende.

| Ação | Quem pode |
| --- | --- |
| `audience.view` — conteúdo, curso, notícia ou calendário com nível de acesso | `public`: todos; `registered`: cadastrado; `supporters`: Membro Apoiador, adm. Centauri, superadm. (moderador não) |
| `supporter.area.view` — áreas inteiras exclusivas (painel completo, Makers, Missões, ferramentas) | Membro Apoiador, adm. Centauri, superadm. |
| `forum.exclusive.read` — ler fórum exclusivo | Membro Apoiador; moderador, adm. Centauri e superadm. (para moderar) |
| `forum.exclusive.post` — publicar em fórum exclusivo | Os mesmos de `forum.exclusive.read`, sem suspensão de publicação |
| `supporter_link.request` — pedir a vinculação da assinatura do Instagram | Cadastrado |
| `supporters.manage` — aprovar, rejeitar, renovar, suspender, ver histórico | Adm. Centauri, superadm. |
| `material.download` de material `affiliates` | Também o Membro Apoiador |
| `site.manage` — link de assinatura e perguntas frequentes das páginas públicas (D-042) | Adm. Centauri, superadm. |
| `organization_request.contact` — pedido de contato para cadastrar organização (D-043) | Qualquer pessoa (limite por IP) |
| `organization_request.submit` — preencher o formulário com o link enviado pelo Clube | Cadastrado (o link liga o formulário à conta) |
| `organization_request.review` — ver, analisar, pedir ajustes, aprovar e recusar solicitações | Adm. Centauri, superadm. |
| `guardian_consent.decide` — aprovar ou recusar a conta de um menor pelo link (D-045) | Adulto cadastrado com o e-mail informado pelo menor (conferido no serviço) |
| `guardian_panel.view` — painel do responsável e retirada da aprovação (D-045) | Adulto cadastrado; vê só os menores ligados à própria conta |
| `planetary.member` — área de membros da Defesa Planetária: treinamento, estação de análise, biblioteca, meu programa, conquistas e certificados (D-046) | Cadastrado (inclui menores) |
| `planetary.campaign.apply` — inscrever-se numa campanha de busca por asteroides (D-046) | Cadastrado (inclui menores), no período de inscrições |
| `planetary.manage` — campanhas, equipes, participantes, detecções, conteúdo, XP, conquistas, ranking e certificados (D-046) | Adm. Centauri, superadm. |

Conta bloqueada perde todas essas ações. Conta de menor aguardando o responsável (`pending_guardian`, D-045) perde tudo, menos leitura pública e chamados, como a bloqueada. Menores (faixa `teen` ou `child`) usam o modo leitor: perdem publicar e criar em fóruns (`forum.*.post`, `forum.*.create`), `material.submit`, `group.create`, `school.request`, `club.create_in_school`, `organization.page.edit`, `organization.projects.edit`, `membership.request`, `wizard.use`, `affiliation.purchase`, `seal.request`, `supporter_link.request`, `organization_request.submit`, `guardian_consent.decide` e `guardian_panel.view`. Continuam lendo, baixando, inscrevendo-se em cursos, denunciando e abrindo chamados. Testes em `policy.test.ts` ("menores de idade (D-045)") e `tests/integration/menores.test.ts`. Testes em `policy.test.ts` ("matriz de permissões — Membro Apoiador") e `tests/integration/apoiador.test.ts`.

Onde cada ação é aplicada (PR D): fórum da plataforma marcado como exclusivo usa `forum.exclusive.read`/`post` no lugar de `forum.public.*` (`loadForumContext`); projeto Makers publicado mostra passo a passo, lista de materiais, vídeo e arquivos só com `supporter.area.view` (quem enviou e a equipe de revisão veem tudo), e o link de download também confere; curso ou evento marcado como exclusivo aceita inscrição só com `audience.view` nível `supporters` (a vitrine continua aberta); `/painel` mostra as áreas com `supporter.area.view`. Testes em `tests/integration/apoiador-areas.test.ts`, inclusive dos acessos negados (conta gratuita, apoiador suspenso, visitante).

Busca do site (D-049): não tem ação própria; cada resultado passa pelas regras que já valem para a página de destino. Visitante: páginas públicas (as que pedem conta aparecem com "Entre para acessar"), organizações ativas e públicas, materiais publicados, cursos publicados ou encerrados, campanhas publicadas e textos/episódios com `audience.view`. Quem entrou: também fóruns e tópicos da plataforma (`forum.exclusive.read` para os exclusivos); fóruns privados de organização, tópicos ocultos ou apagados e perfis de pessoas nunca aparecem. Painel administrativo só com `admin.panel.access`; Moderação só para quem vê a fila. Testes em `tests/integration/busca.test.ts`, inclusive dos acessos negados.
