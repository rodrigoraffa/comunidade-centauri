# Changelog

## 2026-12-18 — Mapa da trajetória da ISS
- Página `/iss`: botão "Ver mapa da trajetória" em cada passagem, com mapa do OpenStreetMap (Leaflet) mostrando o trajeto, o trecho visível, os horários e o local escolhido (D-051).
- Aviso de privacidade atualizado: ao abrir o mapa, as imagens da região vêm do OpenStreetMap.

## 2026-12-13 — Página de links do Clube (D-050)
- Nova página pública `/links`, no estilo do Linktree, com todos os links de linktr.ee/clubecentauri em grupos e um grupo extra com a Comunidade Centauri.
- O visitante alterna entre "Com imagem" (cartões) e "Só texto" (lista); a escolha fica guardada no navegador.
- Mesmo céu estrelado do topo da página inicial. Link no menu Explorar (Clube Centauri), no rodapé e na busca.
- Sem migração e sem custo. Teste: `src/modules/site/links.test.ts` e `public-paths.test.ts`.

## 2026-12-13 — Busca do site com autocompletar (D-049)
- Lupa no cabeçalho de todas as páginas (computador e celular). Abre uma caixa que sugere páginas, cursos e eventos, materiais da Biblioteca e Makers, textos do blog e episódios do CentauriCast, campanhas da Defesa Planetária, fóruns, tópicos e organizações enquanto a pessoa digita, sem diferenciar acentos.
- Atalhos "/" e Ctrl+K; setas para escolher, Enter para abrir, Esc para fechar. Página `/busca` com todos os resultados (também sem JavaScript).
- Cada resultado respeita as permissões de quem busca (visitante só vê o que é público; fóruns só com conta; exclusivos só para apoiadores). Sem migração e sem custo.
- Testes: `src/modules/search/search.test.ts`, `tests/integration/busca.test.ts`, `tests/e2e/busca.spec.ts`.

## 2026-12-13 — Arte "11 anos de Centauri" na página inicial
- Nova seção com a arte comemorativa (colagem da equipe) logo abaixo de "Crie seu clube de astronomia"; topo inalterado.
- Imagem em `public/landing/onze-anos-de-centauri.webp` com texto alternativo descritivo.

## 2026-12-13 — Capa 16:9 nos cursos e eventos (D-048)
- Nova seção "Imagem de capa" no painel de cada curso ou evento, com envio, troca e remoção.
- A capa aparece em 16:9 na página do curso e nos cartões de `/cursos`.
- Migração `20261213000400_curso_capa.sql`. Teste de integração em `tests/integration/formacao.test.ts`.

## 2026-12-13 — Cursos com inscrição externa (D-047)
- Novo campo opcional "Link de inscrição externa" no cadastro de cursos e eventos (`/admin/cursos`). Preenchido, a página do curso leva a pessoa para o link (por exemplo, a Hotmart) e a inscrição pelo site fica desligada.
- Migração `20261213000300_curso_link_externo.sql`. Teste de integração em `tests/integration/formacao.test.ts`.

## 2026-12-13 — "Crie seu clube de astronomia" em destaque
- O assistente de criação de clubes (D-025) passa a se chamar **Crie seu clube de astronomia** em todo o site: menu, rodapé, página inicial, Minha conta, página da organização e PDF do plano. O endereço continua `/assistente`.
- Cabeçalho: link em destaque na barra do computador (no lugar de "Início"; o logo continua levando ao início) e cartão laranja no topo do menu Explorar e do menu do celular. O item aparece também para visitantes, que são levados a entrar (a página continua exigindo conta, D-035).
- Página inicial: nova seção logo abaixo do topo (que não mudou), com os 3 passos e a chamada "Comece o seu clube agora"; o cartão do ecossistema vem primeiro e em laranja.
- `/assistente` redesenhada no padrão da landing: topo com céu estrelado, 3 passos, "o que você recebe", questionário em 4 blocos (mesmas perguntas e regras), planos salvos em cartões e convite para pedir o cadastro do clube por `/cadastrar-organizacao` (a entrada de organizações continua por solicitação aprovada, D-043). O plano gerado ganhou o mesmo convite no final.

## 2026-12-13 — Defesa Planetária (D-046)
- Nova área `/defesa-planetaria` (central de operações): visão geral com parceria Centauri + IASC, campanhas com situação automática e contagens regressivas, detalhes com abas (Sobre, Cronograma, Equipes e participantes, Plataformas, Materiais, Resultados, Certificados, Conquistas).
- Central de Treinamento (YouTube sem cookies), Estação de Análise (links em nova aba), Biblioteca do Pesquisador (arquivos privados com URL assinada, links, capas, categorias e níveis).
- Meu Programa: campanhas, equipe, histórico de XP, treinamentos, materiais, conquistas e certificados; ranking opcional por pessoa e equipe.
- Certificados com modelo, código único, PDF, emissão individual ou em lote, revogação e validação pública em `/certificados/<código>`.
- Painel `/admin/defesa-planetaria` para a administração Centauri editar tudo sem código.
- Testes: unitários (regras e matriz), integração (`tests/integration/defesa-planetaria.test.ts`) e e2e (`tests/e2e/defesa-planetaria.spec.ts`).

## 2026-12-13 — /apoiador vira landing page de conversão
- `/apoiador` ganha formato de landing page para quem chega do Instagram: topo com chamada para assinar, motivos para apoiar, tudo o que a assinatura libera (só áreas que já existem), comparação conta gratuita x Membro Apoiador, para quem é, como funciona em 4 passos, "assine com tranquilidade", perguntas frequentes e chamada final com o botão do Instagram e a ativação do acesso (vinculação do @).
- Sem preço fixo no código (usa a nota de preço configurável em `/admin/paginas`) e sem benefícios novos. Fluxo de vinculação, pedido em análise, suspensão e situação ativa continuam iguais.

## 2026-12-13 — Novo logo no topo da página inicial
- O logo grande do topo passa a ser o emblema com brilho azul (`public/logo-centauri-brilho.png`), do mesmo tamanho de antes; o brilho fica por trás e o restante do topo não se move. Cabeçalho e carteirinha mantêm o logo atual.

## 2026-12-12 — Cadastro de menores com aprovação do responsável (D-045, desligado)
- Chave `minors_signup` (desligada) que abre o cadastro para menores de 18 anos depois da revisão jurídica.
- `/cadastrar/menor`, tela de espera com link para o responsável (WhatsApp ou e-mail), página de aprovação `/responsavel/...` e painel do responsável em `/conta/responsavel` com retirada da aprovação.
- Modo leitor para menores (lê, baixa e faz cursos, sem publicar nem criar nada); perfil sempre oculto; idade mínima configurável na chave, 16 anos por enquanto.
- `/termos` e `/privacidade` com os rascunhos em revisão jurídica, marcados como provisórios.
- Testes unitários (faixas e matriz), de integração (`tests/integration/menores.test.ts`) e e2e (`tests/e2e/menores.spec.ts`).

## 2026-12-12 — Missão de cadastro da organização (D-044)
- Formulário da organização em 5 etapas com barra de progresso, selos por etapa e prévia da página pública.
- Logo opcional enviado no formulário; na aprovação, logo, site oficial, redes sociais, data de fundação e cidade aparecem na página da organização.
- O link do Clube leva a uma página da solicitação ligada à conta do responsável; "Minhas organizações" abre a solicitação quando há ajustes pedidos.

## 2026-12-12 — Conteúdos do Clube completos (D-044)
- Nova página `/conteudos` com todos os artigos do blog e todos os episódios do CentauriCast, mais os cursos do Clube, com abas, busca e paginação.
- Importação do arquivo completo do blog pelo mapa do site, em lotes de 50 (rotina diária e botão "Importar arquivo do blog" no painel), sem duplicar artigos que também vêm pelo feed.
- `/podcast` e a seção "Conteúdos do Clube" da Biblioteca levam à página nova; `/blog` segue como vitrine para visitantes. Menu "Clube Centauri" mostra "Conteúdos do Clube" para quem entrou.
- Painel do conteúdo com busca por título e contagem de artigos e episódios.
- Testes unitários do mapa do site e de integração do arquivo, do reaproveitamento pelo feed e da lista paginada.

## 2026-12-12 — Cadastro de organizações por solicitação (D-043, PR 2)
- Página pública `/cadastrar-organizacao` com o processo, pedido de contato sem conta e perguntas frequentes.
- Formulário completo por link pessoal (`/cadastrar-organizacao/formulario/...`), com conta, até 5 arquivos privados e ajustes pelo mesmo link.
- Painel `/admin/organizacoes/solicitacoes`: busca, filtros por categoria, estado e situação, ficha completa, link do formulário, análise, ajustes, observações internas, aprovação (cria a organização e liga o responsável como administrador) e recusa, com histórico e auditoria.
- Criação livre de organizações fechada: só a administração cria direto; "Minhas organizações" mostra as solicitações da conta.
- Testes de integração do fluxo completo e e2e do pedido de contato e do formulário.

## 2026-12-12 — Assinatura só pelo Instagram e página de planos (D-042, PR 1)
- Nova página pública `/planos`: Explorador (gratuito), Membro Apoiador (assinatura individual pelo Instagram) e seção para clubes científicos e equipes de foguetes.
- `/apoiador` com aviso de cobrança só no Instagram, valor de referência opcional, orientação para quem já assina e perguntas frequentes; `/assinar` redireciona para ela.
- Painel novo `/admin/paginas`: link oficial de assinatura e perguntas frequentes editáveis, com auditoria.
- Painel de apoiadores com busca por nome, e-mail ou @, filtro de recusados, última verificação e responsável pela aprovação.
- Simulador de pagamento desligado em todos os ambientes; `/filiacao` e a contratação antiga levam a `/planos` (comprovantes antigos continuam acessíveis).
- Testes dos cenários obrigatórios 1 a 6 (cadastro, pedido, aprovação, acesso, suspensão sem apagar dados), da RLS das tabelas novas e e2e de `/planos` e `/assinar`.

## 2026-12-12 — Página inicial: projetos e nova arte da FótonAstro
- Nova seção "Leve o universo para a escola" com três cartões ilustrados: "De volta à Lua", "Foguetes de garrafa PET" (leva ao Makers) e "Observe the Moon" (leva ao calendário).
- Arte da FótonAstro substituída; o cupom da FótonAstro é CENTAURI (confirmado pelo Rodrigo). A Sideral Coleções segue com CLUBECENTAURI.

## 2026-12-12 — Menu superior por categorias
- Cabeçalho no modelo pedido pelo Rodrigo (inspirado no site da NASA): "Explorar" com menu suspenso à esquerda, logo ao centro e, à direita, só "Seja apoiador"/"Área do apoiador" e a conta.
- "Explorar" agrupa os links em Comunidade, Aprender, Céu e Clube Centauri; itens que exigem conta continuam aparecendo só para quem entrou (D-040).
- Menu "Conta" reúne Minha conta, Notificações (com contador), Moderação, Painel administrativo e Sair.
- Menus suspensos com `<details>` (funcionam sem JavaScript e pelo teclado); com JavaScript, fecham com Esc, clique fora ou troca de página. Abaixo de 1024 px, menu único com as mesmas categorias.

## 2026-12-12 — Página inicial em formato de landing page
- Topo (logo, título, slogan, botões e trajetória do Clube) mantido exatamente como estava.
- Seções novas ilustradas com as imagens enviadas pelo Rodrigo, otimizadas em WebP (`public/landing/`, 25 a 155 KB) e servidas com `next/image`: "Astronomia para todos" com o banner "Seu universo é maior quando você estuda astronomia"; "Um ecossistema completo" sobre a foto do observatório acima das nuvens; "Do céu da escola à ocular" com a foto dos telescópios e atalhos para calendário, Makers e assistente.
- Nova seção pública "Parceiros do Clube Centauri" com os cupons da FótonAstro (fotonastro.com.br, link de indicação do Clube) e da Sideral Coleções (meteorito.com.br, 5% com CLUBECENTAURI), que as próprias artes anunciam para membros e seguidores.
- Textos e links existentes preservados; sem rolagem horizontal no celular; axe sem violações.

## 2026-12-11 — Membro Apoiador: áreas exclusivas e painel do membro (PR D)
- Painel `/painel` do Membro Apoiador com a situação da assinatura e os atalhos para fóruns exclusivos, Makers, Biblioteca completa, calendário completo, cursos e carteirinha; quem não é apoiador vê o convite (com aviso de pedido em análise ou de suspensão).
- Fórum exclusivo: opção no painel de fóruns; selo "Membros Apoiadores" na lista; quem não é apoiador vê o convite no lugar dos tópicos.
- Centauri Makers: passo a passo, lista de materiais, vídeo e arquivos só para apoiadores (servidor esconde os dados e recusa o download).
- Cursos e eventos com inscrição exclusiva para apoiadores (opção no cadastro da oferta).
- Componente `SupporterLock` para as páginas bloqueadas; menu "Área do apoiador" leva ao painel.
- Testes de integração das três áreas (permitido e negado) e e2e do painel antes e depois da aprovação.

## 2026-12-11 — Membro Apoiador: área pública e navegação (PR C)
- Área pública ampliada (D-040, substitui D-035): Sobre, organizações e páginas de clubes, cursos e eventos, blog e catálogo da Biblioteca abrem sem conta. Baixar materiais, fóruns, Makers, podcast, assistente, Selo e certificados continuam exigindo conta.
- Página nova `/sobre` (a Comunidade e o Clube de Astronomia Centauri).
- Início com a mensagem "A ciência conecta pessoas. A Comunidade Centauri conecta quem quer explorar o universo." e as chamadas para a conta gratuita, o Membro Apoiador e a página Sobre; textos da filiação trocados pelo Membro Apoiador.
- Menu conforme o nível de acesso, com "Seja apoiador" ou "Área do apoiador".
- Calendário: quem não é apoiador vê o mês atual e o seguinte, sem os eventos da comunidade; os demais meses mostram o convite.
- Página da organização: nomes dos responsáveis só para quem entrou.
- Testes: unitários das páginas abertas e da prévia do calendário; e2e dos visitantes atualizados.

## 2026-12-11 — Membro Apoiador: vinculação do Instagram e painel (PR B)
- Página `/apoiador` (aberta a visitantes): o que é o programa, benefícios do plano do Instagram, passo a passo, botão "Assinar no Instagram" e, com conta, o pedido de vinculação com código para mandar por DM ao Clube; mostra a situação (em análise, ativo com data de revisão, suspenso, recusado) e o histórico (D-039).
- Entrada `/apoiador/entrar` para quem acabou de assinar: cria a conta, guarda o @ e volta para `/apoiador` depois da confirmação do e-mail, com o @ já preenchido.
- Painel `/admin/apoiadores`: pedidos em análise (aprovar ou recusar com motivo), apoiadores por situação (ativos, a revisar, suspensos, vencidos), renovar, suspender, reativar, histórico e contadores.
- Rotina diária: Membro Apoiador vence no fim da tolerância, com registro no histórico; avisos só na data de revisão e na véspera.
- Plano do canal Instagram no cadastro de planos (valor 0, individual, área do apoiador); não aparece nem é vendido em `/filiacao`.
- Minha conta e carteirinha mostram o Membro Apoiador.
- Módulo novo `supporters`. Variável nova opcional `INSTAGRAM_PROFILE_URL`.
- Testes: unitários do @, do código e do período; integração do fluxo completo (pedido, permissões, aprovação, @ em duas contas, recusa, suspensão, reativação, renovação, rotina diária, venda bloqueada); e2e do visitante e do pedido até o selo.

## 2026-12-11 — Membro Apoiador: base de segurança e banco (PR A)
- Direito de Membro Apoiador calculado da filiação (ativa, dentro da validade, plano com área do apoiador); suspensa ou vencida perde o acesso na hora (D-039).
- Ações novas na camada de permissões: `audience.view`, `supporter.area.view`, `forum.exclusive.read`, `forum.exclusive.post`, `supporter_link.request`, `supporters.manage`. Apoiador baixa material exclusivo.
- Filiação com origem, aprovação, data de revisão e suspensão; histórico somente inserção; pedidos de vinculação do Instagram (só o @ e um código por DM); nível de acesso em fóruns, cursos e notícias; material ligado a episódio do CentauriCast; função `is_supporter` só para o servidor.
- O banco recusa: filiação manual ativa sem aprovação, aprovador fora da administração, duas filiações do Instagram em vigor, plano do Instagram com preço no site.
- Simulador de pagamento desligado em produção (D-041).
- Migrações `20261211000100_apoiador_tipos.sql` e `20261211000200_apoiador.sql`.
- Testes: matriz (5 ações novas + casos de suspenso, vencido, bloqueado, visitante forjado); integração do direito, das regras do banco e da RLS; unitários do simulador fora de produção.

## 2026-12-10 — Reforços de segurança
- Limite de tentativas de login erradas: 5 por e-mail e 20 por IP em 15 minutos; guarda só o hash; limpeza na rotina diária (D-038).
- Política de conteúdo (CSP) com nonce por requisição: só scripts do próprio site rodam (sai `'unsafe-inline'` de `script-src`).
- `search_path` fixo nas funções do banco (avisos do Security Advisor do Supabase).
- Supabase de produção: senha mínima 8 e troca de senha exigindo login recente.
- Migração `20261210000700_seguranca.sql`.
- Testes: unitários da CSP; integração do limite (e-mail, IP, janela, limpeza, só hash), do `search_path` e da RLS da tabela nova; e2e completo (30) com a CSP nova.

## 2026-12-10 — Categorias gamificadas dos clubes
- Cinco categorias (Nebulosa, Protoestrela, Estrela, Gigante Azul, Supernova) por pontos de atividade dos últimos 12 meses (D-037).
- Recalculadas todo dia pela rotina `/api/cron/filiacoes`, com histórico de cada cálculo.
- A carteirinha mostra a categoria do clube; a página da organização mostra a categoria, os pontos, quanto falta para a próxima e a tabela de pontos.
- Migração `20261210000600_categorias_clubes.sql` (`organization_scores`, `organization_score_history`).
- Testes: unitários das regras e limites; integração da contagem (janela, membros suspensos, conteúdo ocultado, escolas), da gravação e do histórico sem alteração; e2e da carteirinha e da página do grupo.

## 2026-12-10 — Página do membro e carteirinha virtual
- Nova página `/conta/carteirinha` com os dados de membro e a carteirinha virtual: nome completo, clube (com logo, tipo e papel), categoria do clube, membro desde e filiação ativa (D-036).
- Campo opcional e privado "Nome completo" em Minha conta.
- Quem participa de mais de uma organização escolhe qual aparece na carteirinha (ação auditada).
- Migração `20261210000500_carteirinha.sql`.
- Testes: unitários da escolha da organização; integração do nome completo, da escolha permitida e negada e da auditoria; e2e da carteirinha no computador e no celular.

## 2026-12-10 — Login obrigatório
- Só o calendário astronômico e a passagem da ISS ficam abertos a visitantes, além do início, das telas de conta e dos textos legais (D-035). As demais páginas levam a `/entrar` e voltam à página pedida após o login.
- Regra no servidor: `isPublicPath` em `src/modules/permissions` aplicada pelo `src/proxy.ts`; `/forum` também exige sessão na própria página.
- Início: visitantes não veem materiais da Biblioteca nem episódios e artigos; aparece o convite para entrar.
- Testes: unitários da lista de páginas abertas e fechadas; e2e dos visitantes agora conferem o redirecionamento e repetem a navegação com conta.

## 2026-12-10 — Superclube
- Novo tipo exclusivo de organização "Superclube" para o Clube de Astronomia Centauri (D-034): só pode existir um, fica no topo da hierarquia e é atribuído pelo superadministrador em `/admin/organizacoes` (ação `organization.superclub.assign`, auditada).
- `/organizacoes` mostra o Superclube num cartão de destaque acima da lista.
- Migrações `20261210000300_superclube_tipo.sql` e `20261210000400_superclube_regras.sql`.
- Testes: linha nova na matriz de permissões; integração da atribuição, das recusas, da unicidade no banco e da ordem na lista.

## 2026-12-10 — Logo das organizações
- Campo opcional "Logo" no cadastro de grupo independente, equipe e grupo de estudo, com prévia da imagem (D-033).
- Seção "Logo" em Gerenciar para enviar, trocar ou remover o logo de qualquer organização.
- Logo na página da organização e nos cartões de `/organizacoes`, entregue pela rota `/o/[slug]/logo` com a mesma regra de visibilidade da página.
- Só PNG, JPEG ou WebP até 1 MB, conferidos pelo conteúdo; EXIF/XMP retirados antes de guardar.
- Migração `20261210000200_logo_organizacoes.sql`: coluna `organizations.logo_path` e bucket privado `logos`.
- Testes: unitários da verificação e da limpeza de metadados; integração de criação com logo, recusa de imagem inválida, limpeza quando o cadastro falha, permissões de troca e remoção, auditoria e visibilidade de escola pendente.

## 2026-12-10 — Ilustrações nos recursos digitais
- Cada cartão de `/biblioteca/recursos` ganhou uma ilustração própria da sua categoria, sobre o céu estrelado do site, com variação por recurso (D-032).

## 2026-12-10 — Recursos digitais na Biblioteca
- Migração `20261210000100_recursos_digitais.sql`: categorias e recursos digitais, com os 140 recursos (25 categorias) e os 4 conteúdos do Clube trazidos do protótipo da Base44 (D-031).
- Página `/biblioteca/recursos` com as seções "Recursos digitais" e "Conteúdos do Clube", busca e filtros por categoria e nível; atalho no topo da Biblioteca.
- Testes: integração das consultas (contagens, filtros, busca com caracteres curinga, itens ocultos); tabelas novas nas verificações de esquema e de RLS.

## 2026-12-09 — Novo azul da Comunidade
- Azul principal agora é o Pantone 19-3952 TCX Luminous Blue (`#1F3A7D`), com tons derivados; laranja mantido (D-030).

## 2026-12-09 — Site abre antes da configuração do banco
- Sem as variáveis do banco, a página inicial e o calendário abrem com o conteúdo calculado (eventos do céu); materiais, blog, podcast e eventos próprios aparecem quando o banco estiver ligado. `/iss` já não dependia do banco. As demais páginas continuam exigindo a configuração (ver DEPLOYMENT.md).
- Testes no navegador esperam o título da página antes da verificação de acessibilidade (evita falha intermitente).

## 2026-12-09 — Passagens visíveis da ISS
- Nova página `/iss` ("Observe a ISS"), no menu e no calendário: próximas passagens visíveis da Estação Espacial em 10 dias, pela localização do aparelho, por capital ou por latitude e longitude (D-029).
- Dados orbitais do CelesTrak (cache de 6 h no servidor); cálculo no navegador com satellite.js. A localização não sai do aparelho.
- Cabeçalho `Permissions-Policy` libera a geolocalização só para o próprio site.

## 2026-12-08 — Texto do topo da página inicial
- Título "Comunidade Centauri / Conectado com o cosmos" e novo texto de apresentação, definidos pelo Rodrigo.

## 2026-12-08 — Nova página inicial (inspirada no protótipo da Base44)
- Página inicial redesenhada: faixa de abertura escura com céu estrelado em CSS, selo, título em duas cores, botões de cadastro e a trajetória do Clube Centauri (desde 2015, 40+ escolas, 50 mil+ seguidores).
- "Um ecossistema completo": os 10 módulos em cartões com ícones, sobre fundo estrelado, cada cartão inteiro clicável.
- "Astronomia para todos": conta gratuita, rede de clubes e filiação como sustentação do projeto, com link para os planos.
- Convite final "Pronto para explorar o cosmos?" (só para quem não entrou). Quem já entrou vê atalhos para fóruns e organizações no topo.
- Fonte de títulos Barlow Condensed (pacote `@fontsource/barlow-condensed`, servida pelo próprio site) e cabeçalho com o tom mais escuro do tema (D-028).
- Ficou de fora do protótipo: números inventados de clubes e membros, a promessa de "100% gratuito" (há filiação), textos com pouco contraste e cartões que só aparecem com animação.

## 2026-12-08 — Fase 6 (formação)
- Migração `20261208000200_formacao.sql`: relatórios do assistente, ofertas, encontros, inscrições, presença, certificados, versões e critérios do Selo, avaliadores, pedidos, evidências, anexos, avaliações, selos concedidos e histórico; pagamentos agora também servem inscrições; balde privado `seal` (10 MB); RLS em todas as tabelas novas.
- Assistente de criação de clubes com relatório personalizado e PDF (D-025).
- Cursos, oficinas, palestras e eventos: painel, aprovação de preço pelo superadministrador, preço para filiados, inscrição gratuita ou paga (simulada), presença, certificados com validação pública e PDF, relatório CSV (D-026).
- Selo Centauri: versões de critérios com aprovação do superadministrador, pedido da escola com evidências e anexos, avaliação cega com conflito de interesse, desempate, resultado, recurso, vencimento e verificação pública (D-027). Nenhum critério cadastrado: aguardam aprovação.
- Painel financeiro mostra a receita de cursos; menu, rodapé, conta e página da escola com os novos módulos.
- Correção: contagem de inscrições e certificados na lista de cursos do painel (coluna ambígua na consulta).
- Correção do deploy na Vercel: o `next build` tentava pré-renderizar páginas e exigia banco e variáveis no build. Agora todas as páginas são dinâmicas (dependem da sessão) e o build funciona sem segredos.
- Testes: matriz de permissões da Fase 6, regras do assistente, pontuação do Selo, regras de cursos, integração dos três módulos e fluxos no navegador.

## 2026-12-08 — Fase 5 (filiações e operação)
- Migração `20261208000100_filiacoes.sql`: planos, filiações (períodos), pagamentos, eventos do provedor, chamados, mensagens e anexos; gatilho que congela preço de plano aprovado; balde privado `tickets` (10 MB); RLS em todas as tabelas novas.
- Filiações individual, institucional e de grupo: página de planos, contratação, pagamento por PIX, cartão ou boleto **simulados** (D-022), comprovante, "Filiações e pagamentos" na conta, renovação manual e automática (cartão), avisos de vencimento, inadimplência e rotina diária (D-023).
- Direitos ligados à filiação: materiais exclusivos e fóruns privados conforme o plano; clube herda a filiação da escola.
- Painel: planos (rascunho, aprovação pelo superadministrador, encerramento), financeiro (ativas e receita por modalidade, receita por mês, cobranças em aberto, reembolso, relatório CSV) e chamados.
- Central de Suporte com chamados, notas internas, responsável, resolução e anexos (D-024).
- Testes: matriz de permissões da Fase 5, integração de filiações e suporte, fluxos no navegador (contratação, pagamento simulado, comprovante, chamado com anexo, painel).

## 2026-12-07 — Fase 4 (conteúdo)
- Migração `20261207000300_conteudo.sql`: categorias, materiais, arquivos, itens do blog e do podcast, registro de importações, eventos do calendário; balde privado `materials` (50 MB por arquivo); RLS em todas as tabelas novas.
- Biblioteca Centauri e Centauri Makers: catálogo com busca e filtros, página do material (vídeo do YouTube, lista de materiais, ficha com autoria e licença), envio pela comunidade com revisão da equipe (D-018), arquivos com conferência de conteúdo e download por link temporário (D-019), níveis de acesso.
- Blog e CentauriCast importados dos feeds, com tocador de áudio e curadoria no painel (D-020).
- Calendário astronômico por cidade, céu de hoje e eventos próprios da administração (D-021).
- Página inicial com próximos eventos do céu, materiais e episódios; novos links no menu e no rodapé.
- Correção: quem enviou um material em revisão volta para a página do material em vez de ver "página não encontrada".
- Testes: matriz de permissões da Fase 4, conferência de arquivos, leitura de feeds, cálculos astronômicos, integração dos serviços e fluxos no navegador (envio, arquivo falso recusado, download, calendário, celular).

## 2026-12-07 — Fase 3 (comunidade)
- Migração `20261207000200_comunidade.sql`: situação e INEP de organizações, uma participação por pessoa e organização, fóruns, tópicos, mensagens, denúncias, medidas de moderação (somente inserção), notificações internas; RLS em todas as tabelas novas.
- Organizações: criar grupo independente, equipe ou grupo de estudo; pedir cadastro de escola (aprovação pela administração, D-015); criar clube da escola; página pública com responsáveis; gestão de participantes (pedidos, papéis, remoção, saída); convites por link (D-016).
- Fóruns públicos por categoria e fóruns internos das organizações (todos ou pessoas escolhidas); tópicos, respostas, edição e exclusão das próprias mensagens; limites antispam (D-017).
- Moderação conforme a política aprovada (D-014): denúncias com prioridade e prazo, ocultação automática, fila por escopo, decisão com conflito de interesse, advertência, suspensão de 7 dias, proposta de bloqueio.
- Notificações internas com contador no menu; perfil reservado por padrão; painel com escolas pendentes e fóruns públicos.
- Testes: matriz de permissões da Fase 3, regras da política, integração dos serviços e fluxos no navegador (convite, fórum, denúncia, moderação, celular).

## 2026-12-07 — Fase 2 (fundação)
- Projeto Next.js 16 + TypeScript estrito, Tailwind CSS 4, ESLint, Prettier.
- Migração `20261207000100_fundacao.sql`: perfis, consentimentos, papéis globais (máx. 2 superadministradores), organizações com hierarquia, participações, convites, auditoria somente inserção, RLS em todas as tabelas.
- Camada de permissões (`src/modules/permissions`) com testes para cada linha da matriz.
- Cadastro (só maiores de 18, por declaração), confirmação de e-mail, login, recuperação de senha, 2FA por aplicativo.
- Layout responsivo e acessível; painel administrativo inicial (indicadores, usuários, organizações, auditoria).
- Administrador de grupo independente filiado pode criar fórum privado (D-013).
- Testes de integração com o Supabase local, fluxos no navegador com Playwright + axe, CI no GitHub Actions.

## 2026-12-07
- Documentação inicial: CLAUDE.md, README, arquitetura, decisões, roadmap, banco, permissões, segurança, integrações, testes, implantação.
- Aprovada a arquitetura (D-001), custo zero (D-003) e repositório privado (D-005).
