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

## Fase 2 — decisões técnicas (tomadas pelo Claude dentro da autonomia técnica; revisáveis no PR)

### D-006 — Autenticação: Supabase Auth com e-mail e senha, 2FA obrigatório no painel
- **Data:** 07/12/2026 · **Situação:** implementada, aguardando revisão do Rodrigo no PR da Fase 2
- **Contexto:** a Fase 2 exige autenticação segura e recuperação de senha; `SECURITY_PRIVACY_LGPD.md` já previa 2FA para administradores.
- **Solução:** cadastro com e-mail e senha (mín. 8 caracteres, letras e números), confirmação de e-mail obrigatória, recuperação por link, sessões em cookie via `@supabase/ssr`. 2FA por aplicativo autenticador (TOTP) obrigatório para entrar no painel (`ADMIN_REQUIRE_MFA=true`).
- **Justificativa:** o TOTP do Supabase é gratuito e vem ligado em todos os projetos (docs do Supabase, "TOTP MFA API is free to use"); nada de SMS (custo).
- **Impactos:** custo zero. Login social (Google etc.) não foi implementado: decidir depois.

### D-007 — Acesso a dados pelo servidor; RLS como defesa adicional
- **Data:** 07/12/2026 · **Situação:** implementada (detalha D-001)
- **Solução:** o servidor acessa o PostgreSQL por conexão direta (Drizzle + `postgres`), sempre depois da camada `src/modules/permissions`. Todas as tabelas têm RLS ligada; a API pública do Supabase não escreve em nada e só lê o próprio perfil e organizações públicas. O navegador nunca fala direto com o Supabase.
- **Impactos:** migrações SQL em `supabase/migrations` são a fonte da verdade; `src/lib/db/schema.ts` é o espelho tipado (um teste garante que batem).

### D-008 — Next.js 16 sem Cache Components nesta fase
- **Data:** 07/12/2026 · **Situação:** implementada
- **Contexto:** o Next.js 16 traz `cacheComponents`, que exige reorganizar páginas que leem a sessão.
- **Solução:** desligado por enquanto; quase todas as páginas dependem do usuário logado. Reavaliar na Fase 4 (páginas públicas de conteúdo).

### D-009 — Cadastro provisório só para maiores de 18, por declaração
- **Data:** 07/12/2026 · **Situação:** aprovada pelo Rodrigo em 07/12/2026 (vale até as regras para menores serem definidas)
- **Contexto:** regras para menores pendentes de análise jurídica; recomendação aprovada na Fase 1 era beta só com maiores de 18.
- **Solução:** o cadastro exige marcar "Declaro que tenho 18 anos ou mais" e aceitar termos; não coletamos data de nascimento (coleta mínima). O banco recusa cadastro sem a declaração, mesmo por fora da aplicação. A declaração e os aceites ficam em `consents` com a versão do documento (`rascunho-2026-12-07`).
- **Pendente:** textos de termos de uso e privacidade (as páginas `/termos` e `/privacidade` são marcadores provisórios, sem conteúdo jurídico).

### D-010 — Identidade visual a partir do logo do Clube
- **Data:** 07/12/2026 · **Situação:** aplicada; logo enviado pelo Rodrigo
- **Solução:** cores extraídas do logo oficial: azul-noite `#313464` (substituído pelo Luminous Blue, ver D-030) e laranja `#F49727`, com tons derivados em `src/app/globals.css`. Logo no cabeçalho, na página inicial e como ícone do site (`public/logo-centauri.png`, `src/app/icon.png`). Fonte do sistema até haver fonte oficial.
- **Pendente:** versão do logo em arquivo vetorial (SVG) e fonte oficial, se existirem.

### D-011 — Testes e CI
- **Data:** 07/12/2026 · **Situação:** implementada
- **Solução:** Vitest (unitários e matriz de permissões), Vitest contra o Supabase local (integração, RLS), Playwright + axe (fluxos no navegador, computador e celular, acessibilidade). CI no GitHub Actions.
- **Impactos:** usa minutos gratuitos do GitHub Actions em repositório privado (2.000 min/mês no plano Free); cada execução completa leva cerca de 10 min. Se apertar, rodar os fluxos no navegador só em PRs para `main`.

### D-012 — Regras adicionais do painel e da hierarquia
- **Data:** 07/12/2026 · **Situação:** aprovadas pelo Rodrigo em 07/12/2026
- Só superadministrador bloqueia contas com papel global; ninguém bloqueia a si mesmo; superadministrador não remove o próprio papel (evita ficar sem acesso).
- Bloquear exige motivo, registrado na auditoria.
- Hierarquia de organizações com no máximo 3 níveis; escolas e grupos independentes ficam no topo; clubes, equipes e grupos de estudo podem ter organização-mãe.
- Mudanças de papéis globais ficam na auditoria como "restritas" (só superadministradores leem); administrador Centauri vê o restante ("parcial").

### D-013 — Fóruns privados para grupos independentes filiados
- **Data:** 07/12/2026 · **Situação:** aprovada pelo Rodrigo
- **Decisão:** o administrador de um grupo independente com filiação ativa pode criar fórum privado do grupo, como o administrador institucional faz na escola.
- **Impactos:** matriz e camada de permissões atualizadas; fóruns em si chegam na Fase 3.

## Fase 3 — comunidade

### D-014 — Política de moderação
- **Data:** 07/12/2026 · **Situação:** aprovada pelo Rodrigo
- **Documento:** https://claude.ai/artifact/Bfq6matUhMV1LPQYksRVbT (resumo público em `/moderacao/politica`).
- **Regras aplicadas no código:** motivos urgentes (risco a menor, ameaça, dado pessoal) ocultam o conteúdo na hora e têm prazo de 24 h; ofensa, conteúdo impróprio, desinformação e direitos autorais, 48 h; spam e demais, 5 dias úteis. Três denúncias de pessoas diferentes ocultam até a análise. Gradação: orientação, advertência (vale 12 meses), suspensão de publicar por 7 dias (só administração Centauri), proposta de bloqueio (moderação propõe, administração decide). Ninguém decide caso do qual é parte (autor ou denunciante). Autor é avisado da ocultação com o motivo e o prazo de recurso (15 dias).
- **Moderação no beta:** Rodrigo (07/12/2026). **Pendente:** revisão jurídica sobre menores; recurso pela Central de Suporte chega na Fase 5.

### D-015 — Verificação de escolas
- **Data:** 07/12/2026 · **Situação:** aprovada pelo Rodrigo em 07/12/2026
- **Problema:** qualquer pessoa poderia criar uma página em nome de uma escola.
- **Solução proposta:** pedido de cadastro de escola fica "em análise" até a administração Centauri aprovar. O pedido aceita código INEP (8 dígitos, único entre escolas não recusadas). A administração confere no Catálogo de Escolas do INEP e, se possível, confirma com a escola. Recusa exige motivo. Quem pediu vira administrador institucional e é avisado do resultado. Escola pendente não aparece para o público e não cria clubes.
- **Alternativas:** e-mail institucional da escola (muitas escolas públicas não têm domínio próprio); declaração assinada (burocrático para o beta).
- **Também nesta proposta:** papéis por tipo (escola: administrador institucional, professor, participante; clube: coordenador, professor, participante; grupos: administrador do grupo, professor, participante); o último gestor não pode sair nem deixar a gestão sem indicar outro.

### D-016 — Convites por link, sem envio de e-mail
- **Data:** 07/12/2026 · **Situação:** implementada (decisão técnica, revisável)
- **Contexto:** o provedor de e-mail ainda está pendente.
- **Solução:** o gestor cria o convite e recebe um link para enviar pelo canal que preferir. O link vale 14 dias, uma única vez, e só para a conta com o e-mail convidado. O banco guarda apenas o hash do token.

### D-017 — Fóruns: texto simples, limites antispam e perfis reservados
- **Data:** 07/12/2026 · **Situação:** implementada (decisão técnica, revisável)
- **Solução:** mensagens em texto simples (sem HTML nem Markdown, evitando injeção de código); até 5 tópicos e 30 mensagens por hora por pessoa; até 20 denúncias por hora. Autor edita e apaga a própria mensagem (apagar a primeira remove o tópico). Fóruns públicos criados pela administração, em 11 categorias iniciais do Documento Mestre. Fórum interno pode ser da organização inteira ou só de pessoas escolhidas.
- **Perfis:** só pessoas cadastradas veem perfis; por padrão aparece só o nome. A pessoa pode optar por mostrar a apresentação e as participações em fóruns públicos. A página pública da organização mostra só os responsáveis adultos e o número de participantes.
- **Notificações:** só dentro da plataforma nesta fase (resposta em tópico, pedidos de entrada, decisões, moderação).

## Fase 4 — conteúdo

### D-018 — Regras de publicação e armazenamento da Biblioteca e Makers
- **Data:** 07/12/2026 · **Situação:** aprovada pelo Rodrigo (07/12/2026)
- **Decisão:** até 50 MB por arquivo; vídeos só como link do YouTube (sem envio de vídeo); materiais enviados por usuários só são publicados depois da revisão da equipe Centauri.
- **Como ficou:** podem enviar professores, coordenadores de clube e administradores institucionais (matriz da seção 7). Fluxo rascunho → em revisão → publicado ou devolvido com orientação. Quem enviou não revisa o próprio material. A administração publica direto e define o nível de acesso (público, cadastrados, filiados).

### D-019 — Arquivos no Supabase Storage, com envio direto
- **Data:** 07/12/2026 · **Situação:** implementada (decisão técnica, revisável)
- **Solução:** balde privado `materials` no Supabase Storage (já incluído no plano gratuito: 1 GB, sem conta nova), atrás do adaptador `src/adapters/storage`. O navegador envia o arquivo direto ao armazenamento por link assinado (a Vercel limita o corpo das requisições a 4,5 MB); depois o servidor confere tipo, tamanho e assinatura do conteúdo (bytes iniciais) e apaga o que não confere. Download só por rota que verifica a permissão e devolve link temporário de 60 s.
- **Consequência:** a política de segurança de conteúdo libera conexão ao endereço do Supabase. Se o 1 GB acabar, avaliar Cloudflare R2 (gratuito até 10 GB) trocando só o adaptador.

### D-020 — Blog e CentauriCast importados por feed
- **Data:** 07/12/2026 · **Situação:** implementada (decisão técnica, revisável)
- **Solução:** importação diária às 6 h (Vercel Cron, limite do plano Hobby) e botão "Importar agora" no painel. Guardamos título, resumo, imagem e link (blog) e o endereço do áudio (podcast); o texto completo fica no site do Clube. Sem duplicar por `guid`; ajustes feitos pela administração não são sobrescritos. Itens podem ser ocultados ou destacados.

### D-021 — Calendário astronômico calculado na própria plataforma
- **Data:** 07/12/2026 · **Situação:** implementada (decisão técnica, revisável)
- **Solução:** Astronomy Engine (MIT) calcula fases da Lua, estações, eclipses (com visibilidade local), oposições, elongações, conjunções Lua–planeta, perigeu ("superlua") e picos das principais chuvas de meteoros, sem API externa. Referência: as 27 capitais ou latitude e longitude informadas. A administração cadastra eventos próprios (observações, lives).
- **Fica para depois:** passagens de satélites (CelesTrak), previsão do tempo e todos os municípios do IBGE.

## Fase 5 — filiações e operação

### D-022 — Pagamentos por simulador até a escolha do provedor; planos aprovados pelo superadministrador
- **Data:** 08/12/2026 · **Situação:** simulador aprovado pelo Rodrigo ("decidir depois" no cartão de decisão, 08/12/2026); demais pontos são decisões técnicas revisáveis
- **Solução:** cobranças passam pelo adaptador `src/adapters/payments`. Hoje só existe o simulador (`PAYMENTS_PROVIDER=simulated`): gera PIX, cartão e boleto falsos e uma tela para simular aprovação ou recusa. Nenhum dinheiro circula; o comprovante diz "simulado". Sem a variável, a contratação fica desligada. Não há rota de webhook enquanto não houver provedor real (o simulador não tem autenticação).
- **Planos:** nenhum preço está no código. A administração Centauri cadastra o plano como rascunho; só o superadministrador aprova e põe à venda (`plans.approve`). Plano aprovado não muda preço, duração nem direitos (gatilho no banco): para mudar, cria-se outro e encerra-se o antigo.
- **Reembolso:** só o superadministrador, com motivo; cancela a filiação.

### D-023 — Regras de validade e renovação
- **Data:** 08/12/2026 · **Situação:** implementada (decisão técnica, revisável)
- **Solução:** cada contratação ou renovação é um período. A filiação começa na confirmação do pagamento; se já houver uma em vigor, o novo período começa quando ela terminar. Duração vem do plano (institucional: 12 meses, Documento Mestre). Nova cobrança cancela a anterior ainda não paga. Renovação automática só com cartão; a cobrança é criada 7 dias antes do fim. Avisos internos 30, 7 e 1 dia antes. Cobrança não paga após o vencimento vira "vencida" (inadimplência). Rotina diária às 7 h (Vercel Cron).
- **Direitos:** filiação ativa de escola vale para os clubes da escola; participantes ativos de organização filiada recebem o acesso a materiais exclusivos se o plano incluir. Fórum privado exige plano que inclua fóruns privados. Calculados a cada acesso, nunca guardados.
- **Comprovante:** número `CC-AAAA-NNNNNN`, página para imprimir ou salvar em PDF. Não substitui nota fiscal (pendente).

### D-024 — Central de Suporte
- **Data:** 08/12/2026 · **Situação:** implementada (decisão técnica, revisável)
- **Solução:** chamados com identificador `CC-NNNNN`, as 9 categorias do Documento Mestre, histórico, responsável da administração Centauri, notas internas (invisíveis para quem abriu), registro obrigatório da resolução e notificações internas. Anexos PDF ou imagem até 10 MB, até 5 por chamado, em balde privado, com conferência do conteúdo e link temporário. Até 5 chamados por hora por pessoa.
- **Conta bloqueada** ainda abre e acompanha chamados: é o caminho de recurso previsto na política de moderação.

## Fase 6 — formação

### D-025 — Assistente de criação de clubes por regras, com login
- **Data:** 08/12/2026 · **Situação:** implementada (decisão técnica, revisável)
- **Solução:** questionário de 12 perguntas (público, idade, estrutura, tempo, recursos, interesses, objetivo, olimpíadas). O relatório sai de regras fixas e versionadas (`RULES_VERSION` em `src/modules/wizard/engine.ts`), sem IA e sem custo: diagnóstico, organização sugerida, atividades com o motivo da escolha, materiais da Biblioteca, projetos, roteiro da primeira reunião, cronograma em 4 períodos e plano de implantação. Cada relatório guarda a versão das regras que o gerou.
- **Acesso:** exige cadastro (para guardar o histórico e evitar abuso); até 30 relatórios por dia por pessoa; só a própria pessoa vê e exclui os seus. Download em PDF gerado no servidor (pdf-lib, MIT).

### D-026 — Cursos e eventos com preço aprovado pelo superadministrador e certificado com código público
- **Data:** 08/12/2026 · **Situação:** implementada (decisão técnica, revisável)
- **Solução:** a administração Centauri cadastra cursos, oficinas, palestras e eventos (online, presencial ou híbrido), com encontros, vagas, carga horária e presença mínima. Oferta gratuita é publicada direto. Oferta paga vai para aprovação do superadministrador, como os planos (D-022); preço aprovado não muda (gatilho no banco). Pode haver preço especial para filiados, também aprovado. Nenhum preço está no código.
- **Inscrição:** gratuita confirma na hora; paga gera cobrança pelo mesmo simulador das filiações e confirma no pagamento. Vagas contadas com trava da oferta no banco. Cancelamento pela própria pessoa antes do início.
- **Certificados:** emitidos pela administração depois de encerrada a oferta, só para quem atingiu a presença mínima. Código `XXXX-XXXX-XXXX` validado em página pública (mostra nome, curso, carga horária e situação, sem e-mail). Revogação com motivo, registrada na auditoria. PDF gerado no servidor.

### D-027 — Selo Centauri: estrutura pronta, critérios só com aprovação do superadministrador
- **Data:** 08/12/2026 · **Situação:** estrutura implementada; **critérios aguardando o Rodrigo** (proposta em https://claude.ai/artifact/T6TV1pAZ5uqVxXUoRnFFEh)
- **Solução:** critérios ficam em versões. A administração Centauri monta a versão (critérios, pontos, obrigatórios, níveis, validade, prazos); só o superadministrador aprova. Versão aprovada não muda (gatilho); aprovar uma nova aposenta a anterior. **Nenhuma versão vem cadastrada**: enquanto o Rodrigo não aprovar, escolas não conseguem pedir o Selo.
- **Pedido:** a escola (administrador institucional) preenche evidências por critério, anexa PDF ou imagem (balde privado `seal`, 10 MB, conferência de conteúdo) e envia. Equipe confere, designa avaliadores, decide e registra o resultado; a escola pode recorrer no prazo da versão. Histórico somente inserção.
- **Avaliação:** avaliadores são administradores Centauri marcados pelo superadministrador. Avaliação cega (não vê as notas dos outros). Antes de ver as evidências, declara ausência de conflito; tem conflito quem participa ou participou da escola nos últimos 2 anos. Desempate por terceiro avaliador quando a diferença passa do limite da versão. Zero em critério obrigatório impede o Selo.
- **Validade:** o Selo vence sozinho no fim da validade (rotina diária das filiações). Página pública de verificação por código e selo na página da escola.

### D-028 — Página inicial com faixas escuras e fonte de títulos
- **Data:** 08/12/2026 · **Situação:** aplicada; revisável no PR
- **Contexto:** o Rodrigo pediu uma página inicial inspirada no protótipo feito na Base44 (centauriplus.base44.app), aproveitando só os pontos positivos.
- **Solução:** faixas de largura total com céu estrelado em CSS (`.starfield`), tom `space-950` (#12142e), fonte de títulos Barlow Condensed via `@fontsource` (sem chamadas a serviços externos, custo zero), ícones SVG próprios em `src/components/icons.tsx`. Corpo do site continua claro. Complementa a D-010 enquanto não houver fonte oficial.
- **Números exibidos:** são do Clube de Astronomia Centauri (fornecidos pelo Rodrigo), rotulados como tal; não são métricas da plataforma. Atualizar em `TRAJECTORY` (`src/app/page.tsx`).

### D-029 — Passagens visíveis da ISS calculadas no navegador
- **Data:** 09/12/2026 · **Situação:** implementada (decisão técnica, revisável no PR)
- **Contexto:** o Rodrigo pediu uma página com as próximas passagens visíveis da ISS a partir da localização da pessoa, como a página "Observe a ISS" do site do Clube.
- **Solução:** página pública `/iss`. O servidor baixa o TLE da ISS do CelesTrak (público, gratuito, sem chave) e guarda por 6 horas (`unstable_cache`, mais cópia em memória se o CelesTrak cair). O navegador calcula as passagens com satellite.js (MIT, SGP4) nos próximos 10 dias. Passagem visível = ISS a 10° ou mais do horizonte, iluminada pelo Sol (fora da sombra da Terra) e Sol a −6° ou menos para o observador; mínimo de 1 minuto. Mostra aparecimento, ponto mais alto, desaparecimento (com direção), duração e magnitude estimada.
- **Localização (LGPD):** a pessoa escolhe usar a localização do aparelho (só ao clicar), uma capital ou latitude e longitude. As coordenadas são arredondadas a 0,01° e usadas só no navegador: não vão ao servidor, não ficam em cookie nem no aparelho. A página diz isso. `Permissions-Policy` passou de `geolocation=()` para `geolocation=(self)`.
- **Limites:** horários podem variar alguns minutos depois de manobras da estação; com TLE de mais de 30 dias a página não faz previsão.

### D-030 — Azul da Comunidade: Pantone 19-3952 TCX Luminous Blue
- **Data:** 09/12/2026 · **Situação:** aprovada pelo Rodrigo (pediu "deixe as cores da comunidade centauri nessa", com a amostra do Pantone)
- **Solução:** o azul principal passa de `#313464` para `#1F3A7D` (valor medido na amostra enviada). Tons derivados no mesmo matiz em `src/app/globals.css` (`brand-50` a `brand-900` e `space-950`); laranja `#F49727` mantido. Cor do navegador no celular (`themeColor`) em `#142652`.
- **Acessibilidade (WCAG AA):** branco sobre `brand-700` 10,7:1; `brand-900` sobre o laranja 6,5:1; laranja sobre `brand-700` 4,75:1; `brand-700` sobre `brand-50` 9,6:1.
- **Observação:** o logo (PNG) continua com o azul antigo; trocar quando houver versão nova do arquivo.

### D-031 — Recursos digitais na Biblioteca (migrados do protótipo da Base44)
- **Data:** 10/12/2026 · **Situação:** aprovada pelo Rodrigo (escolheu "seção própria" e incluir a aba Conteúdos)
- **Contexto:** o protótipo CentauriPlus na Base44 tem, na Biblioteca, 140 recursos digitais curados em 25 categorias (simuladores, ciência cidadã, MOOCs, olimpíadas etc.) e 4 conteúdos do Clube (2 artigos do blog, 1 episódio do CentauriCast, 1 curso no YouTube). São links externos; a Biblioteca atual foi feita para materiais com arquivo, autoria, licença e revisão.
- **Alternativas:** (A) seção própria de links; (B) acrescentar um campo de link aos materiais e encaixar os recursos nas 11 áreas atuais.
- **Solução:** alternativa A. Tabelas `resource_categories` e `digital_resources` (migração `20261210000100_recursos_digitais.sql`), já com os dados migrados. Página pública `/biblioteca/recursos` com as seções "Recursos digitais" e "Conteúdos do Clube", busca por nome, descrição ou instituição, filtro por categoria e por nível (Básico, Intermediário, Avançado). Funciona sem JavaScript. O link abre em nova aba (`noopener noreferrer`).
- **Impactos:** sem custo nem serviço novo. Só links públicos, sem dados pessoais. RLS ligado e sem acesso pela API pública, como as demais tabelas. Itens podem ser ocultados (`hidden`) ou destacados (`featured`). Sete links oficiais ainda não têm https e foram mantidos como estão na Base44.
- **Pendente:** tela no painel para cadastrar, editar e ocultar recursos (por enquanto, só por migração). O endereço `/biblioteca/recursos` deixa de servir um material cujo slug seja `recursos`.

### D-032 — Ilustrações próprias nos recursos digitais
- **Data:** 10/12/2026 · **Situação:** implementada a pedido do Rodrigo ("add ilustrações dos materiais"), revisável no PR
- **Contexto:** os cartões de `/biblioteca/recursos` só tinham texto.
- **Alternativas:** (A) puxar a imagem de capa (og:image) ou o ícone de cada site; (B) desenhar ilustrações próprias por categoria.
- **Solução:** alternativa B. Uma cena em SVG para cada uma das 29 categorias (planeta, foguete, telescópio, troféu etc.), em traço branco com destaque laranja sobre o céu estrelado do site (`src/app/biblioteca/recursos/art.tsx`). Cada recurso ganha uma variação estável calculada do título: cor e posição do brilho, estrelas e espelhamento.
- **Justificativa:** imagens dos sites têm direitos autorais, podem mudar ou sair do ar, pesam mais e exigiriam liberar novos domínios na política de segurança (CSP). As ilustrações próprias não têm custo, não fazem requisição externa e seguem a identidade visual.
- **Acessibilidade:** as ilustrações são decorativas (`aria-hidden`); o título do cartão diz o que é o recurso.

### D-033 — Logo das organizações
- **Data:** 10/12/2026 · **Situação:** implementada a pedido do Rodrigo ("no cadastro dos grupos, equipes inserir uma opção para inserir um logo"), revisável no PR
- **Contexto:** grupos, equipes e escolas só tinham nome e texto; não havia como mostrar a identidade visual de cada um.
- **Alternativas:** (A) envio direto ao armazenamento com URL assinada, como na Biblioteca (D-018); (B) a imagem vai no próprio formulário (ação de servidor) e o servidor guarda no armazenamento.
- **Solução:** alternativa B, porque no cadastro a organização ainda não existe e o logo é pequeno. Campo opcional "Logo" no cadastro de grupo independente, equipe e grupo de estudo; seção "Logo" em `/o/[slug]/gerenciar` para enviar, trocar ou remover (vale para todos os tipos, inclusive clubes e escolas). Só PNG, JPEG ou WebP, até 1 MB, com o conteúdo conferido pelos primeiros bytes; SVG fica de fora porque pode conter script. EXIF, XMP e blocos de texto são retirados antes de guardar (a foto pode carregar a localização). Coluna `organizations.logo_path` e bucket privado `logos` (migração `20261210000200_logo_organizacoes.sql`). A imagem é entregue pela rota `/o/[slug]/logo`, que aplica a mesma regra de visibilidade da página (pública para organização ativa e pública; nos demais casos, só para participantes e administração). O logo aparece na página da organização e nos cartões de `/organizacoes`.
- **Permissões:** enviar, trocar e remover usam `organization.page.edit` (gestores da organização). Trocas e remoções geram registro em `audit_log` (`organization.logo.set` / `organization.logo.remove`).
- **Impactos:** sem custo novo (Supabase Storage no plano gratuito). O limite do corpo das ações de servidor subiu de 1 MB para 2 MB (`next.config.ts`) para caber o logo. Cada exibição do logo passa pelo servidor da Vercel (bucket privado); com cache de um dia para organizações públicas, o tráfego é pequeno.
- **Pendente:** logo nos formulários de criação de clube (página da escola) e de pedido de escola; por enquanto, ali o logo é enviado depois, em "Gerenciar".

### D-034 — Superclube: tipo exclusivo do Clube de Astronomia Centauri
- **Data:** 10/12/2026 · **Situação:** implementada a pedido do Rodrigo ("crie uma categoria única para o Centauri: SUPERCLUBE"), revisável no PR
- **Contexto:** o Clube de Astronomia Centauri, mantenedor da plataforma, estava cadastrado como grupo independente, igual a qualquer outro grupo.
- **Alternativas:** (A) novo tipo de organização exclusivo; (B) só um selo visual no perfil; (C) tipo exclusivo no topo da hierarquia, com escolas e grupos vinculados a ele. O Rodrigo escolheu A, com destaque no topo de `/organizacoes`.
- **Solução:** valor `superclub` no tipo `organization_type` (rótulo "Superclube"). Só pode existir um (índice único parcial no banco) e ele fica no topo da hierarquia (sem organização-mãe). Ninguém cria um Superclube pelo cadastro: o superadministrador transforma um grupo independente ativo em Superclube (ou desfaz) em `/admin/organizacoes`, ação `organization.superclub.assign`, com registro em `audit_log`. Papéis iguais aos do grupo independente (administrador do grupo, professor, participante); o administrador do grupo pode criar fórum privado como no grupo independente. Em `/organizacoes`, o Superclube aparece num cartão de destaque acima da lista e não entra no filtro de tipo.
- **Impactos:** sem custo. Duas migrações (`20261210000300_superclube_tipo.sql` acrescenta o valor; `20261210000400_superclube_regras.sql` cria as regras, em arquivo separado porque o Postgres só usa um valor novo de enum depois da transação que o criou). Filiação: o Superclube não tem modalidade de filiação própria (como clubes e equipes).
- **Depois de publicar:** o superadministrador clica em "Tornar Superclube" na linha do Clube de Astronomia Centauri em `/admin/organizacoes`.

### D-035 — Login obrigatório, exceto calendário e ISS
- **Data:** 10/12/2026 · **Situação:** substituída pela D-040 (PR C); era aprovada pelo Rodrigo ("vamos deixar apenas o calendario e a passagem da iss como pontos abertos, todo o resto o usuario deve estar logado com sua conta")
- **Contexto:** fóruns, Biblioteca, Makers, organizações, blog, podcast, cursos, Selo, filiação e validação de certificados abriam para visitantes.
- **Solução:** lista única de páginas abertas em `src/modules/permissions/public-paths.ts` (`isPublicPath`), aplicada no servidor pelo `src/proxy.ts`: sem sessão, qualquer outra página redireciona para `/entrar?next=<página>`. Continuam abertos, além do calendário e da ISS: o início (porta de entrada, sem materiais nem episódios para visitantes), as telas de conta (entrar, criar, recuperar e redefinir senha, verificação), termos, privacidade e política de moderação (precisam ser lidos antes do cadastro), `/acesso-negado` e as rotas técnicas `/auth/*` e `/api/*`, que fazem a própria verificação (confirmação de e-mail e tarefas agendadas com `CRON_SECRET`). As permissões finas da matriz continuam valendo depois do login.
- **Impactos:** sem custo. A validação de certificados (`/certificados`) e a vitrine de planos (`/filiacao`) passam a exigir conta; se o Rodrigo quiser que terceiros validem certificados sem conta, basta incluir `/certificados` na lista. Testes e2e dos visitantes passaram a conferir o redirecionamento.

### D-036 — Página do membro e carteirinha virtual
- **Data:** 10/12/2026 · **Situação:** implementada a pedido do Rodrigo ("uma pagina do usuario, com seus dados de membro, também deve ter uma carteirinha virtual onde vai estar cadastrado o nome completo, qual clube ele pertence, qual categoria esse clube gamificado")
- **Solução:** página `/conta/carteirinha` com os dados de membro (nome completo, nome de exibição, e-mail, membro desde, papéis na plataforma, organizações com papel e situação, filiações ativas) e a carteirinha virtual (nome completo ou, sem ele, o nome de exibição; clube com logo, tipo e papel; categoria do clube; membro desde; filiação ativa). O nome completo é um campo novo, opcional e privado em "Minha conta". A carteirinha mostra uma organização da qual a pessoa participa (participação e organização ativas): sem escolha, prefere clube, depois Superclube, grupo independente, equipe, grupo de estudo e escola; com mais de uma, a pessoa escolhe (ação auditada `profile.card_organization`).
- **Categoria do clube:** o Rodrigo escolheu (cartão de decisão, 10/12/2026) uma categoria gamificada por **pontos de atividade**; regras em D-037.
- **Impactos:** sem custo. Migração `20261210000500_carteirinha.sql` (colunas `profiles.full_name` e `profiles.card_organization_id`). A página só abre para quem entrou (D-035) e só mostra os dados da própria pessoa.

### D-037 — Categorias gamificadas dos clubes
- **Data:** 10/12/2026 · **Situação:** aprovada pelo Rodrigo ("FAÇA", em resposta à proposta https://claude.ai/artifact/YSdcFPcfxJBdLJPibmqZ4H, aceitando as 6 decisões como propostas)
- **Categorias:** Nebulosa (0 ponto), Protoestrela (50), Estrela (150), Gigante Azul (300) e Supernova (500), pela soma dos últimos 12 meses.
- **Pontos:** membro ativo 2 (até 40); tópico ou resposta de membro no fórum, não ocultado, 1 (até 60); material de membro publicado na Biblioteca 10 (até 80); projeto Makers de membro publicado 15 (até 90); certificado de curso ou evento emitido para membro 5 (até 60); plano de clube no assistente 10 (até 10); filiação da organização ativa 50; Selo Centauri vigente do clube ou da escola a que pertence: Bronze 40, Prata 70, Ouro 100; conteúdo de membro ocultado pela moderação: menos 5 cada. Total nunca negativo.
- **Regras:** janela móvel de 12 meses (clube parado desce); participam clubes, grupos independentes, equipes, grupos de estudo e o Superclube, não escolas; atividade de quem participa de dois clubes conta para os dois; membros bloqueados ou com suspensão em vigor não geram pontos; sem ranking público. A categoria aparece na carteirinha e na página da organização, com os pontos, quanto falta para a próxima e a tabela de pontos.
- **Solução:** módulo `gamification` (regras puras em `scoring.ts`, contagem em SQL). A rotina diária `/api/cron/filiacoes` recalcula todas as organizações e grava `organization_scores` (situação atual) e `organization_score_history` (histórico, sem alteração). Organização ainda sem cálculo gravado: a categoria é calculada na hora, sem gravar.
- **Impactos:** sem custo (usa a rotina diária existente). Migração `20261210000600_categorias_clubes.sql`. Os pontos do Selo só passam a contar depois que os critérios do Selo forem aprovados e houver Selos concedidos; níveis com outros nomes não pontuam até esta tabela ser ajustada.

### D-038 — Reforços de segurança após a revisão de 10/12/2026
- **Data:** 10/12/2026 · **Situação:** aprovada pelo Rodrigo ("ok" à revisão de segurança com as correções sem custo)
- **Contexto:** revisão pedida pelo Rodrigo ("estamos protegidos de invasores?"). Nenhuma falha grave: autorização no servidor, RLS em todas as tabelas (Security Advisor sem erros), arquivos privados com URL assinada, cabeçalhos de segurança, nenhum segredo no repositório e 0 vulnerabilidades conhecidas nas dependências (`npm audit --omit=dev`).
- **Correções no código:**
  - Limite próprio de login errado: 5 por e-mail e 20 por IP em 15 minutos (`sign_in_failures`, só o hash do valor; limpeza diária). O limite do Supabase Auth vê só o IP do servidor da Vercel e não segurava tentativas contra uma conta.
  - CSP com nonce por requisição e `'strict-dynamic'`, montada em `src/proxy.ts` (`src/lib/csp.ts`); sai o `'unsafe-inline'` de `script-src`. Estilos inline continuam liberados (atributo `style` do React).
  - `search_path` fixo em todas as funções do esquema `public` (aviso "Function Search Path Mutable" do Security Advisor), com teste que impede funções novas sem ele.
- **Mudanças no painel do Supabase (produção, feitas em 10/12/2026):** senha mínima 8 (igual à aplicação) e "Secure password change" ligado (trocar a senha exige login recente).
- **Fica de fora:** bloqueio de senhas vazadas (HaveIBeenPwned) só existe no plano Pro do Supabase (custo); "Require current password" não foi ligado para não quebrar a redefinição de senha por e-mail; extensão `citext` no esquema `public` (aviso do Advisor) não foi movida, pois mudar de esquema pode quebrar colunas e funções e o risco é baixo.
- **Impactos:** sem custo. Migração `20261210000700_seguranca.sql`. Efeito colateral do limite por e-mail: quem errar 5 vezes (ou alguém tentando pela pessoa) espera 15 minutos; o link de recuperar senha continua funcionando.

### D-039 — Membro Apoiador com validação manual da assinatura do Instagram
- **Data:** 11/12/2026 · **Situação:** aprovada pelo Rodrigo (cartão de decisão "Aprovar com as recomendações", sobre o plano https://claude.ai/artifact/DhZBLjtrAAP42qFmbhXeA5)
- **Contexto:** o programa de assinaturas passa a se chamar "Membro Apoiador — Comunidade Centauri" e a porta de entrada é a assinatura nativa do Instagram, que o Rodrigo já ativou. A plataforma vira majoritariamente exclusiva para apoiadores. A documentação oficial da Meta (Instagram Platform) não tem nenhuma API ou permissão que informe assinantes, pagamentos ou cancelamentos.
- **Solução:** o apoiador não é um campo do perfil: é um direito calculado a cada pedido a partir de uma filiação individual ativa, dentro da validade, de plano com `grants_supporter_area` (`ActorEntitlements.supporter`). A filiação ganha origem (`payment`, `instagram`, `manual`), quem aprovou, data de validação, data de revisão e suspensão (status `suspended`). O banco recusa filiação manual ativa sem aprovação registrada, aprovador que não seja da administração Centauri e duas filiações do Instagram em vigor para a mesma pessoa. Histórico próprio somente inserção (`affiliation_history`). Pedidos de vinculação em `instagram_link_requests` (só o @ e um código mandado por DM ao Clube; nunca senha ou código de login). Nível de acesso `audience` (público, cadastrado, apoiador) em fóruns, cursos e eventos, e notícias e episódios; os padrões mantêm o que existe hoje.
- **Fluxo (definido pelo Rodrigo em 11/12/2026):** depois de pagar no Instagram, o assinante recebe o link de criação de conta. A página cria a conta e registra o pedido com o @; o link sozinho não libera acesso. A administração confere no app e aprova. Validade de 1 mês, com 7 dias de tolerância para a revisão; renovar estende a mesma filiação.
- **Implementação do fluxo (PR B):** página `/apoiador` e entrada `/apoiador/entrar` abertas a visitantes (antecipam parte da D-040, porque quem chega do Instagram ainda não tem conta). O @ informado no cadastro fica nos dados do cadastro e aparece preenchido no pedido, que a pessoa confirma com um clique depois de ativar a conta (a confirmação do e-mail impede criar o pedido no mesmo passo). Código de 4 caracteres sem 0/O e 1/I. Avisos ao membro na revisão e na véspera do fim; vencida pode ser renovada depois de nova conferência.
- **Áreas exclusivas (PR D):** fóruns da plataforma podem ser marcados como exclusivos (moderação lê para moderar); nos projetos Centauri Makers quem não é apoiador vê título, resumo e créditos, e o passo a passo, a lista de materiais, o vídeo e os arquivos ficam para apoiadores; cursos e eventos podem ter inscrição exclusiva com a vitrine aberta; painel `/painel` com os atalhos das áreas. Materiais `affiliates` da Biblioteca passam a se chamar "Exclusivo para Membros Apoiadores e filiados". Notícias e episódios com nível de acesso ficam para depois (a coluna já existe).
- **Ações novas:** `audience.view`, `supporter.area.view`, `forum.exclusive.read`, `forum.exclusive.post`, `supporter_link.request`, `supporters.manage` (ver `docs/USER_ROLES_PERMISSIONS.md`). Membro Apoiador também baixa material exclusivo da Biblioteca.
- **Escopo decidido:** clubes e escolas continuam gratuitos; ficam exclusivos fóruns exclusivos, Biblioteca completa, Makers, Missões e extras. Missões Centauri entram numa versão mínima. Preço fica no Instagram: o plano do Instagram tem preço 0 no site (regra no banco).
- **Impactos:** sem custo. Migrações `20261211000100_apoiador_tipos.sql` e `20261211000200_apoiador.sql`. Entrega em 5 PRs (A: base de segurança e banco; B: vinculação e painel de apoiadores; C: área pública; D: áreas exclusivas e painel do membro; E: Missões, avisos e indicadores). Riscos: cancelamento no Instagram não chega ao site (mitigado pela validade curta); recebimento sem CNPJ; termos do plano Hobby da Vercel para uso comercial; o @ é dado pessoal (política de privacidade depende da revisão jurídica).

### D-040 — Área pública ampliada (substitui D-035)
- **Data:** 11/12/2026 · **Situação:** aprovada pelo Rodrigo junto com D-039; implementada no PR C
- **Solução:** além do que a D-035 deixava aberto, visitantes passam a ver: Sobre, Benefícios e como assinar, diretório de organizações e clubes, vitrines de cursos e eventos, notícias selecionadas e amostras da Biblioteca. O calendário aberto mostra os próximos 30 dias; o ano inteiro e os eventos da comunidade ficam para apoiadores. A ISS continua aberta.
- **Implementação (PR C):** `PUBLIC_PATTERNS` em `src/modules/permissions/public-paths.ts` abre `/sobre`, `/organizacoes`, `/o/<slug>` (e o logo), `/cursos`, `/cursos/<slug>`, `/blog`, `/biblioteca` e `/biblioteca/<slug>`; continuam fechados `/organizacoes/minhas`, `/o/<slug>/gerenciar`, `/biblioteca/novo`, `/biblioteca/meus`, recursos e arquivos, fóruns, Makers, podcast, assistente, Selo, certificados e filiação. Na Biblioteca o visitante vê o catálogo e a página do material, mas baixar exige conta (e o material exclusivo, apoiador). No blog, o visitante vê os 6 artigos mais recentes (destaques primeiro). Na página da organização, os nomes dos responsáveis só aparecem para quem entrou. O calendário abre o mês atual e o seguinte (`monthInPreview`), sem os eventos cadastrados como "Comunidade" (`entriesForAudience`); os outros meses mostram o convite para o Membro Apoiador. Administração Centauri vê tudo. O menu mostra Fóruns e Makers só para quem entrou e um link "Seja apoiador" (ou "Área do apoiador"). O início tem a mensagem "A ciência conecta pessoas…", e as chamadas "Crie sua conta gratuita", "Torne-se Membro Apoiador" e "Conheça a Comunidade".

### D-041 — Simulador de pagamento nunca vale em produção
- **Data:** 11/12/2026 · **Situação:** aprovada pelo Rodrigo junto com D-039
- **Contexto:** no simulador (D-022) a própria pessoa confirma o pagamento. Em produção, com qualquer plano aprovado, isso daria filiação ativa (e, com D-039, Membro Apoiador) sem pagar.
- **Solução:** `paymentProviderFor` devolve nulo para o simulador quando `VERCEL_ENV=production`, mesmo com `PAYMENTS_PROVIDER=simulated`. Também apagar `PAYMENTS_PROVIDER` das variáveis de produção na Vercel. Prévias e desenvolvimento continuam com o simulador.

### D-042 — Assinatura só individual pelo Instagram; sem cobrança no site
- **Data:** 12/12/2026 · **Situação:** aprovada pelo Rodrigo (mensagem "Atualização de arquitetura comercial" e cartão de decisão do plano revisado, opção "Manter o nome Membro Apoiador")
- **Contexto:** o Rodrigo chegou a pedir planos pagos para clubes (Clube Filiado) e escolas (Escola Parceira), mas no mesmo dia definiu a regra comercial: toda assinatura paga é individual e feita só pelo sistema nativo de assinaturas do Instagram. O site não tem checkout, cobrança recorrente, planos institucionais pagos nem simulação de pagamento. Organizações entram na rede por solicitação com aprovação da administração (PR 2).
- **Alternativas:** renomear o programa para "Assinante Centauri" (recomendado) ou manter "Membro Apoiador". O Rodrigo escolheu manter o nome.
- **Solução (PR 1):**
  - `/planos` (pública) mostra só o Explorador (gratuito) e o Membro Apoiador (assinatura pelo Instagram, benefícios do plano do Instagram cadastrado em `/admin/planos`) e a seção "Tem um clube científico ou equipe de foguetes?", que leva ao cadastro institucional.
  - `/apoiador` continua como página principal e ganhou: aviso de que a cobrança é só no Instagram, valor de referência opcional, orientação para quem já assina e perguntas frequentes. `/assinar` e `/assinar/entrar` redirecionam para `/apoiador` e `/apoiador/entrar`.
  - Link oficial de assinatura editável em `/admin/paginas` (tabela `site_settings`, chave `instagram_subscribe_url`, só `https://`). Sem valor no painel, vale a variável `INSTAGRAM_PROFILE_URL`. Texto opcional do valor (`supporter_price_note`).
  - Perguntas frequentes editáveis (tabela `site_faqs`, por página: apoiador, planos, organizações), com perguntas iniciais escritas a partir das regras aprovadas (D-009, D-039, D-042); a administração edita, oculta ou apaga.
  - Painel `/admin/apoiadores`: busca por nome, e-mail ou @; situações Pendentes, Aprovados, A revisar, Suspensos, Expirados e Recusados; última verificação (aprovação ou renovação) e quem aprovou.
  - Simulador de pagamento desligado em todos os ambientes (`paymentProviderFor` sempre nulo; `PAYMENTS_PROVIDER` ignorada). `/filiacao`, `/filiacao/contratar/*` e `/filiacao/pagamento/*` redirecionam para `/planos`; comprovantes antigos (`/filiacao/recibo`) continuam acessíveis. Tabelas de filiações, pagamentos e histórico ficam guardadas.
  - Validação continua manual (D-039): declarar-se assinante não libera nada; só `supporters.manage` aprova; suspender tira o acesso sem apagar conta, perfil nem histórico.
- **Ações novas:** `site.manage` (adm. Centauri, superadm.).
- **Impactos:** sem custo. Migração `20261212000100_configuracoes_site.sql` (tabelas `site_settings` e `site_faqs`, RLS ligada e fechadas para a API pública). Supera a D-022 e a D-041 no que diz respeito ao simulador. Cursos pagos ficam sem contratação (eram dependentes do simulador; preços de cursos pagos já estavam pendentes).

### D-043 — Organizações entram por solicitação com aprovação da administração
- **Data:** 12/12/2026 · **Situação:** aprovada pelo Rodrigo (mensagem "Atualização de arquitetura comercial" e cartão do plano revisado, recomendações 2, 4 e 5)
- **Contexto:** clubes, equipes e escolas não pagam para entrar (D-042). O Rodrigo pediu um formulário enviado pelo Clube e aprovação manual, sem criação automática de organização.
- **Solução (PR 2):**
  - `/cadastrar-organizacao` (pública): explica o processo, recebe pedido de contato sem conta (campo-armadilha contra robôs; até 3 pedidos por hora por IP, guardado só como hash) e mostra perguntas frequentes da página "organizações".
  - A administração gera em `/admin/organizacoes/solicitacoes` um link pessoal do formulário (vale 30 dias, aparece uma vez; o banco guarda só o hash) e envia ao responsável por WhatsApp ou e-mail. Ainda não há envio automático de e-mail.
  - `/cadastrar-organizacao/formulario/[token]` exige conta (18+, D-009). O primeiro envio liga a solicitação à conta; outra conta não abre o formulário. Campos de identificação, responsável e atividades; até 5 arquivos opcionais (PDF ou imagem, 10 MB) em bucket privado, vistos só pela administração.
  - Situações: Aguardando preenchimento, Recebida, Em análise, Aguardando ajustes, Aprovada, Recusada. Pedir ajustes reabre o mesmo link. Observações internas não aparecem para o responsável. Histórico somente inserção.
  - Aprovar cria a organização ativa e vincula o responsável como administrador (escola: administrador institucional; clube de astronomia ou ciências: coordenador; equipe de foguetes ou robótica, grupo de estudos e outras: administrador do grupo), na mesma transação, com auditoria e aviso ao responsável. Não cria filiação nem assinatura.
  - Criação livre fechada: `group.create` e `school.request` passam a ser só da administração Centauri; `/organizacoes/nova` leva quem não é da administração a `/cadastrar-organizacao`. Nenhuma organização existente muda.
- **Ações novas:** `organization_request.contact` (qualquer pessoa), `organization_request.submit` (cadastrado, com link válido), `organization_request.review` (adm. Centauri, superadm.; moderador não).
- **Impactos:** sem custo. Migração `20261212000200_solicitacoes_organizacoes.sql` (tabelas `organization_requests`, `organization_request_files`, `organization_request_history`, bucket privado `organization-requests`, perguntas frequentes iniciais). Supera a regra "Qualquer usuário cadastrado pode criar grupo independente". Pendente: envio automático do link por e-mail (precisa de provedor de e-mail, custo zero a avaliar).

### D-044 — Conteúdos do Clube completos: blog inteiro e CentauriCast inteiro
- **Data:** 12/12/2026 · **Situação:** pedido do Rodrigo ("blog completo com todos os artigos e podcast completo"); PR aguardando aprovação
- **Contexto:** o conteúdo estava espalhado. "Conteúdos do Clube" (Biblioteca) tinha só 4 links de exemplo; o feed do Wix entrega só os 20 artigos mais recentes (o blog tem 379 no mapa do site); a página do CentauriCast cortava em 50 dos 254 episódios do feed.
- **Solução:**
  - Página única `/conteudos` ("Conteúdos do Clube"), com abas Tudo, Blog, CentauriCast e Cursos e outros, busca por título/resumo e paginação (24 por página), sem JavaScript. Exige conta, como o podcast já exigia (D-040).
  - `/podcast` e `/biblioteca/recursos?secao=club` levam a `/conteudos`; `/blog` continua como vitrine pública para visitantes (6 artigos) e leva quem entrou a `/conteudos?tipo=blog`. No menu, "Conteúdos do Clube" para quem entrou; "Blog" para visitantes.
  - Arquivo do blog: leitura do mapa `blog-posts-sitemap.xml` (deduzido do `BLOG_FEED_URL`, ou `BLOG_SITEMAP_URL`) e, de cada artigo ainda ausente, só os metadados públicos do cabeçalho (título, resumo, imagem, data). Continua sem copiar o texto completo. Lotes de até 50 artigos: um por dia na rotina `/api/cron/importar` e um por clique em "Importar arquivo do blog" no painel. O artigo vindo do mapa usa o endereço como identificador; quando o feed traz o mesmo artigo, a linha é reaproveitada (sem duplicar).
- **Impactos:** sem custo e sem migração. Variável opcional nova `BLOG_SITEMAP_URL`. Painel do conteúdo ganhou busca por título. A coluna `audience` de `content_items` (D-040) segue sem uso nas listas.

### D-044 — Formulário de organização em etapas, com logo, publicado ao aprovar
- **Data:** 12/12/2026 · **Situação:** aprovada pelo Rodrigo (pedido de logo, data de fundação, redes sociais, site e visual "gamificado"; no cartão, escolheu manter o formulário só com o link do Clube)
- **Solução:**
  - O link enviado pelo Clube liga a solicitação à conta que o abre primeiro e leva a `/cadastrar-organizacao/solicitacao/[id]`, visível só para esse responsável (outras contas veem "não encontrada"). Solicitação já decidida não aceita novo responsável.
  - "Missão de cadastro" em 5 etapas (Identidade, Responsável, Atividades, Logo e materiais, Revisão e envio), com barra de progresso, selo por etapa concluída, aviso de campos obrigatórios antes de avançar e prévia de como a página da organização vai ficar. Se o envio voltar com erro, abre a etapa do primeiro campo com problema.
  - Logo opcional (PNG, JPEG ou WebP, até 1 MB, conferido e sem metadados, bucket privado `logos`), visto só pelo responsável e pela administração até a aprovação.
  - Na aprovação, logo, site oficial, redes sociais, data de fundação e cidade/UF vão para a organização e aparecem na página pública. Telefone e e-mail do responsável continuam só com a administração.
- **Impactos:** sem custo. Migração `20261212000300_formulario_organizacao.sql` (coluna `logo_path` nas solicitações; colunas `website`, `social_links`, `founded_on`, `city`, `state` em `organizations`). Pendente: o líder editar esses dados da organização depois da aprovação (próximo PR).

### D-045 — Cadastro para qualquer idade, com aprovação do responsável (desligado até a revisão jurídica)
- **Data:** 12/12/2026 · **Situação:** pedido do Rodrigo ("abrir para qualquer pessoa, independente da idade"); textos e desenho **aguardando a revisão da advogada** indicada por ele. Código pronto atrás de uma chave **desligada**. Não supera a D-009 enquanto a chave estiver desligada.
- **Contexto:** a D-009 limitou o beta a maiores de 18 até as regras para menores serem definidas. Legislação conferida em 12/12/2026: LGPD art. 14; Enunciado CD/ANPD nº 1/2023; Lei 15.211/2025 (ECA Digital, em vigor desde 17/03/2026: padrão mais protetivo, supervisão parental, contas de até 16 anos vinculadas a responsável, sem perfilamento para publicidade); Decreto 12.880/2026 e guia preliminar da ANPD sobre aferição de idade.
- **Atualização (12/12/2026, Rodrigo):** escolheu o **modo leitor** para todos os menores, sempre com aprovação do responsável (cartão "Modo leitor, com aprovação"), e pediu para abrir **já a partir de 16 anos** ("permita de 16 anos pra cima ja"). Menores de 16 continuam fora até a revisão da advogada. A coluna `min_age` da chave guarda a idade mínima (16 na migração). Com aprovação do responsável para todos, a dúvida se "até 16 anos" (ECA Digital, art. 24) inclui quem tem 16 não muda nada.
- **Termos e privacidade provisórios:** `/termos` e `/privacidade` passam a mostrar os rascunhos do pacote, marcados como provisórios e em revisão jurídica (recomendação no cartão de publicação; `TERMS_VERSION = rascunho-2026-12-12`). Só entram em produção com o ok do Rodrigo.
- **Pacote para a advogada:** Claude Doc https://claude.ai/artifact/WuuZGuSWZNCwrAtXar6Msg (Termos de Uso, Política de Privacidade, consentimento do responsável, inventário de dados e 8 pontos para decidir). Rascunho, não é parecer jurídico.
- **Solução (proposta já programada):**
  - Chave `minors_signup` na tabela `platform_flags`, desligada, com `min_age = 16`. Só o superadministrador liga, pelo editor SQL: `update public.platform_flags set enabled = true where key = 'minors_signup';` (baixar a idade: `min_age`). Com ela desligada o gatilho de cadastro recusa menores e o site mostra só o cadastro 18+; ligada, o banco recusa quem tem menos de `min_age`.
  - Faixas: criança (menos de 12 anos, ECA art. 2º), adolescente (12 a 17), adulto. Calculadas da data de nascimento, que só contas de menores informam (adultos seguem por declaração, sem data).
  - `/cadastrar/menor`: apelido, e-mail, senha, data de nascimento e e-mail do responsável. A conta nasce com situação `pending_guardian` e só vê `/conta/aguardando-responsavel`, onde gera o link (30 dias, só o hash no banco) e manda por WhatsApp ou e-mail; pode corrigir o e-mail do responsável.
  - `/responsavel/[token]`: o responsável entra (ou cria conta de adulto) **com o mesmo e-mail informado e confirmado**, confere a data de nascimento, informa nome e parentesco, declara ser responsável legal e aprova ou recusa. Aprovar ativa a conta e liga as duas contas; tudo registrado em `consents` (`guardian_consent`, com versão) e na auditoria (sensibilidade restrita).
  - `/conta/responsavel`: painel do responsável com faixa, situação, escolas e clubes do menor; retirar a aprovação para a conta na hora (`pending_guardian`). Pedidos de exclusão pela Central de Suporte.
  - Modo leitor: o menor lê fóruns e conteúdos, baixa materiais, acompanha calendário e faz cursos, mas não publica em fórum nenhum, não cria tópicos, materiais ou organizações, não pede entrada em organização, não usa o assistente, não compra nem pede assinatura. Pode denunciar e abrir chamado. Perfil sempre oculto (serviço e gatilho no banco). Desbloquear pelo painel não libera conta aguardando responsável. Não há mensagens privadas na plataforma.
  - Entrada pela escola ou clube: o convite de organização existente funciona depois da aprovação do responsável; a escola não substitui os pais (ponto 4 do pacote).
- **Ações novas:** `guardian_consent.decide` e `guardian_panel.view` (adulto cadastrado; o serviço confere e-mail e vínculo). Menores perdem as ações de publicar, criar, pedir entrada, comprar e agir como responsável (lista `DENIED_TO_MINORS` em `policy.ts`).
- **Impactos:** sem custo. Migração `20261213000100_cadastro_menores.sql` (valor `pending_guardian` em `account_status`, tabelas `platform_flags` (com `min_age`) e `minor_accounts`, novos tipos em `consents`, gatilhos `handle_new_user` e `profiles_minor_private`). Pode ir para produção com a chave desligada sem mudar nada para os usuários.
- **Pendente:** revisão jurídica dos 8 pontos e dos textos; trocar `/termos` e `/privacidade` pelos textos aprovados (e as versões `TERMS_VERSION` e `GUARDIAN_CONSENT_VERSION`); envio automático do link por e-mail (precisa de provedor, D pendente); aviso ao responsável quando o menor faz 18 anos; exclusão automática de pedidos recusados ou vencidos (prazo a confirmar, proposta de 90 dias); controlador de dados enquanto o Clube não tem CNPJ.

### D-046 — Defesa Planetária: campanhas de busca por asteroides, treinamento, XP e certificados
- **Data:** 13/12/2026 · **Situação:** pedido do Rodrigo (especificação "Implementação do módulo Defesa Planetária"); administração escolhida por ele no cartão "Quem pode administrar a Defesa Planetária?" → **só a administração Centauri**. Implementado no PR da Defesa Planetária, aguardando aprovação.
- **Solução:** módulo `planetary-defense` dentro da plataforma (mesmas contas, permissões e painel `/admin`, com MFA). Área `/defesa-planetaria` com visão geral, campanhas (atual, próximas, histórico, detalhes com 8 abas), Central de Treinamento (vídeos do YouTube), Estação de Análise (plataformas), Biblioteca do Pesquisador (arquivos no Supabase Storage, links), Meu Programa, Conquistas, Ranking (opcional) e Certificados. Painel `/admin/defesa-planetaria` edita tudo sem código: textos, logo do parceiro, campanhas, cronograma, equipes, participantes, detecções, vídeos, plataformas, materiais, categorias, regras de XP, conquistas, modelos e emissão de certificados.
- **Regras:**
  - Situação da campanha calculada pelas datas no fuso de São Paulo (aguardando inscrições, inscrições abertas, encerradas, em andamento, concluída), com ajuste manual opcional (inclusive "cancelada"). Contagens regressivas só para abertura das inscrições e início; nenhuma para concluídas. Campanhas simultâneas são permitidas; nada fixo no código.
  - Inscrição: pelo site (modo interno, com aceite da coordenação), por link externo ou nenhuma. Menores em modo leitor (D-045) podem participar; nunca aparecem pelo nome no ranking nem em listas públicas.
  - Detecções são registradas como **preliminares** (ou provisórias / não confirmadas) e nunca como confirmadas. XP por detecção só depois da validação da coordenação.
  - XP configurável (regras com pontos, ativo e "exige validação"): vídeo introdutório 50, material/vídeo de treinamento 20, atividade orientada 30, campanha concluída 100, participação ativa 50, detecção validada 40. Lançamentos só por inserção (gatilho), sem duplicar a mesma origem. XP não é reconhecimento científico oficial.
  - Conquistas com critérios configuráveis (treinamentos, campanhas, participação validada, detecções validadas, XP total, manual). "Tripulação de Elite" é manual. Nunca apresentadas como certificação da NASA ou da IASC.
  - Ranking individual e por equipe, **desligado por padrão**; mostra nomes de exibição e respeita a preferência de cada pessoa; menores aparecem como "Participante reservado".
  - Certificados nunca saem na inscrição: exigem participação validada pela coordenação; emissão individual ou em lote; código único (XXXX-XXXX-XXXX), PDF e revogação. A validação pública em `/certificados/<código>` mostra só nome no certificado, campanha, período, parceria e data (altera a D-040, que mantinha `/certificados` fechado; vale também para certificados de cursos, que já mostravam só esses dados).
  - Participantes não alteram a própria pontuação, não validam atividades e não emitem certificados (ação `planetary.manage` só para a administração Centauri; testes de permissão).
- **Marca IASC:** o Rodrigo enviou o logo da IASC em 13/12/2026; ele é usado como logo padrão do parceiro, substituível ou removível no painel. Antes de divulgar, confirmar a autorização de uso da marca com a IASC. Fotos do Pan-STARRS e do Astrometrica enviadas por ele: conferir créditos.
- **Dados reais iniciais:** Campanha 01 (05/11–09/12/2026, 10 equipes, 40 participantes, 8 detecções preliminares, concluída), Campanha 02 (inscrições 10–20/01/2027, campanha 01–25/02/2027) e Campanha 03 (inscrições 01–10/04/2027, campanha 30/04–25/05/2027). Plataformas e vídeos entram com nomes genéricos e **sem endereço**, até a administração informar.
- **Impactos:** sem custo. Migração `20261213000200_defesa_planetaria.sql` (21 tabelas `asteroid_*`, RLS ligado e sem acesso direto de `anon`/`authenticated`). Usa os buckets existentes `materials` e `logos`.
- **Pendente:** URLs e nomes das plataformas, links dos vídeos, materiais da Biblioteca, assinatura do certificado, autorização da marca IASC, envio de e-mails (depende de provedor).

### D-047 — Curso ou evento com inscrição externa (ex.: Hotmart)

- **Data:** 13/12/2026. **Situação:** proposta, aguardando o Rodrigo mesclar o PR.
- **Contexto:** o curso Astronomy with English é vendido na Hotmart. O cadastro de cursos não tinha campo para link externo, e todo curso pago caía na inscrição com pagamento do próprio site, desligada pela D-042.
- **Decisão:** campo opcional "Link de inscrição externa" (`offerings.external_url`, só `https://`, até 500 caracteres). Preenchido, a página do curso mostra o botão "Inscrever-se na página do curso" (nova aba, `noopener noreferrer`) e a inscrição pela plataforma é recusada no servidor. O valor cadastrado fica só como informação; com valor 0, a página mostra "Consulte na página de inscrição" em vez de "Gratuito". Oferta paga continua passando pela aprovação de preço do superadministrador antes de publicar.
- **Impactos:** sem custo. Migração `20261213000300_curso_link_externo.sql` (uma coluna nova, sem mexer em dados). Presença e certificados da plataforma não se aplicam a quem se inscreve fora.

### D-048 — Imagem de capa 16:9 nos cursos e eventos

- **Data:** 13/12/2026. **Situação:** pedida pelo Rodrigo; aguardando ele mesclar o PR.
- **Decisão:** cada curso ou evento pode ter uma capa, enviada em `/admin/cursos/<id>` (seção "Imagem de capa"). Mesma conferência dos logos: PNG, JPEG ou WebP pelo conteúdo real, até 1 MB, sem metadados, bucket privado `logos` com nome novo a cada envio. A capa aparece em 16:9 na página do curso e na lista `/cursos`; imagens em outra proporção são recortadas no centro. É servida por `/cursos/<endereço>/capa` com a mesma visibilidade da página (rascunho só para a equipe). Trocar, remover ou apagar o rascunho apaga o arquivo antigo.
- **Impactos:** sem custo. Migração `20261213000400_curso_capa.sql` (coluna `offerings.cover_path`). Sem mudança no bucket.

### D-049 — Busca do site com autocompletar

- **Data:** 13/12/2026. **Situação:** pedida pelo Rodrigo; aguardando ele mesclar o PR.
- **Contexto:** o Rodrigo pediu uma caixa de busca em todas as páginas, com autocompletar enquanto a pessoa digita, para achar qualquer coisa do site.
- **Decisão:** lupa no cabeçalho de todas as páginas (computador: à direita do logo, antes de "Seja apoiador", porque à esquerda não cabe sem sobrepor o logo em telas de 1024 px; celular: ao lado do botão Menu). Abre uma janela com sugestões a cada tecla (espera de 180 ms), resultados por grupo, setas + Enter, Esc, atalhos "/" e Ctrl+K. Enter sem escolher leva a `/busca?q=...`, que também funciona sem JavaScript. A barra do computador passou de grade para flex com as laterais flexíveis, para nunca sobrepor o logo.
- **Fontes:** lista de páginas no código (`src/modules/search/pages.ts`, com palavras-chave) e consultas `LIKE` sem acento (`translate(lower(...))`) em organizações, Biblioteca/Makers, cursos e eventos, blog/CentauriCast, campanhas da Defesa Planetária, fóruns e tópicos. Rota `/api/busca` (aberta, como as demais de `/api/`) e página `/busca` (pública).
- **Permissões:** só aparece o que a pessoa já veria navegando: organizações ativas e públicas; materiais publicados (catálogo público; download e passo a passo Makers seguem bloqueados); cursos publicados ou encerrados; campanhas publicadas; textos e episódios não ocultos conforme `audience.view`; fóruns e tópicos só para quem entrou, só os da plataforma (fórum privado de organização fica fora), exclusivo só com `forum.exclusive.read`, nunca tópico oculto ou apagado. Páginas de administração e moderação só para quem tem o papel. Perfis de pessoas não entram na busca (privacidade e menores).
- **Impactos:** sem custo e **sem migração** (nenhuma extensão nova; volume do beta não pede índice). Se a busca ficar lenta com muito conteúdo, o próximo passo é `pg_trgm` + `unaccent` com índices (migração, pedir aprovação).

### D-050 — Página de links do Clube no estilo Linktree (/links)

- **Data:** 13/12/2026. **Situação:** aprovada pelo Rodrigo em 13/12/2026 (ok para publicar).
- **Contexto:** o Rodrigo pediu uma página própria que imite a ideia do Linktree, com todos os links de https://linktr.ee/clubecentauri organizados, e a opção de ver cada link como cartão completo com imagem ou só texto. Depois pediu o mesmo fundo da landing, adaptado.
- **Decisão:** rota pública `/links` (entra em `public-paths.ts`, porque o objetivo é a bio do Instagram). Links em lista no código (`src/modules/site/links.ts`), nos grupos do Linktree (Em destaque, Oportunidades, Recomendações do Clube Centauri, CentauriCast, Faça parte do Clube) e um grupo extra "Na Comunidade Centauri" (Membro Apoiador, Crie seu clube, Defesa Planetária). Fundo `starfield` da página inicial ocupando a página toda. Alternância "Com imagem" / "Só texto" no topo, guardada no navegador (`localStorage`), sem conta. Imagens largas ocupam o cartão; logos quadrados viram miniatura ao lado do título; links sem imagem mostram ícone.
- **Adaptações:** "Deixe seu recado" (formulário do Linktree) leva a `/suporte`. "CentauriCast no YouTube" leva à playlist do CentauriCast que o Rodrigo indicou.
- **Impactos:** sem custo e **sem migração**. As imagens são carregadas do CDN do Linktree (`ugc.production.linktr.ee`, permitido pela CSP `img-src https:`); se o Clube sair do Linktree ou trocar uma arte, salvar as imagens em `public/links/` com nome novo. Editar links pelo painel exigiria tabela nova (migração, pedir aprovação).

### D-051 — Mapa da trajetória da ISS com OpenStreetMap
- **Data:** 18/12/2026 · **Situação:** OpenStreetMap escolhido pelo Rodrigo ("use o openstreetmap", 18/12/2026); demais pontos são decisões técnicas revisáveis no PR
- **Contexto:** o Rodrigo pediu, na página `/iss`, um mapa da trajetória visto de cima, como o do astroviewer.net.
- **Solução:** cada passagem tem o botão "Ver mapa da trajetória", que abre um mapa Leaflet (BSD-2) com blocos do OpenStreetMap (`tile.openstreetmap.org`, gratuito, com atribuição). O mapa mostra o trajeto da ISS enquanto ela está acima do horizonte (tracejado), o trecho visível (laranja), os pontos em que aparece, fica mais alta e some, com horário, e o local escolhido. O trajeto vem do mesmo cálculo das passagens (D-029), feito no navegador.
- **Privacidade:** o mapa só carrega quando a pessoa abre. Aí o navegador pede ao OpenStreetMap as imagens da região mostrada; as coordenadas não são enviadas. A página avisa. A CSP já permitia imagens `https:`.
- **Limites:** a política de uso dos blocos do OpenStreetMap vale para uso leve. Se o tráfego crescer muito, trocar por outro provedor de blocos (com aprovação, se tiver custo).

## Pendentes (por prioridade)

| Prioridade | Pendência | Bloqueia | Recomendação |
| --- | --- | --- | --- |
| 2 | Provedor de e-mail | Homologação com usuários reais (o e-mail embutido do Supabase tem limite baixo por hora) | Resend, plano gratuito |
| 2 | Regras para menores | Ligar a chave `minors_signup` (D-045, código pronto) | Revisão da advogada do pacote https://claude.ai/artifact/WuuZGuSWZNCwrAtXar6Msg |
| 3 | Mais moderadores para o beta | Nada (Rodrigo modera por enquanto) | Indicar 1 ou 2 voluntários |
| — | Provedor de pagamentos | Nada: D-042 definiu que o site não cobra (assinatura só pelo Instagram) | Só com autorização específica do Rodrigo |
| 4 | Preços e benefícios das modalidades | Pôr planos à venda (cadastro e aprovação já existem no painel) | Estudo de preços separado |
| 1 | Critérios, níveis e renovação do Selo (6 decisões da proposta) | Pedidos de Selo pelas escolas (estrutura pronta, D-027) | Aprovar a proposta https://claude.ai/artifact/T6TV1pAZ5uqVxXUoRnFFEh e cadastrá-la no painel |
| 3 | Professores convidados como avaliadores do Selo | Nada (hoje só administradores Centauri avaliam) | Decidir junto com os critérios |
| 4 | Preços de cursos pagos | Cursos pagos (gratuitos já funcionam) | Cadastrar e aprovar no painel, como os planos |
| 5 | Domínio | Beta com escolas | .com.br após escolha do nome |
| 6 | WhatsApp oficial | Nada no beta | Adiar |
| — | Formalização e CNPJ do Clube | Cobrança real | — |
| — | Nota fiscal e compra por escolas públicas | Filiação institucional pública | Boleto, nota e proposta para empenho |
| — | Duração das filiações individual e de grupo | Nada (cada plano define a sua) | 12 meses, como a institucional |
| 2 | Textos de termos de uso e política de privacidade | Homologação com usuários reais | Claude rascunha; revisão jurídica |
| 3 | Logo em SVG e fonte oficial (se houver) | Nada | Enviar quando possível |
