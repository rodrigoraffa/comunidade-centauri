# Defesa Planetária (módulo `planetary-defense`, D-046)

Área de ciência cidadã para as campanhas de busca por asteroides do Clube (CENTAURI ASTRONOMY CLUB ASTEROID SEARCH, em colaboração com a IASC). Usa as contas, permissões e o painel da plataforma: não há outro login.

## Páginas

| Caminho | Quem vê | Conteúdo |
|---|---|---|
| `/defesa-planetaria` | todos | Visão geral, parceria, números, campanhas, como participar |
| `/defesa-planetaria/campanhas` e `/campanhas/<slug>` | todos | Atual, próximas, histórico; detalhes com 8 abas (`?aba=`) |
| `/defesa-planetaria/treinamento`, `/estacao`, `/biblioteca` | conta | Vídeos, plataformas, materiais (visitante vê o convite) |
| `/defesa-planetaria/meu-programa`, `/conquistas`, `/certificados` | conta | Painel do participante |
| `/defesa-planetaria/ranking` | conta, se ligado | Ranking individual e por equipe |
| `/certificados/<código>` | todos | Validação pública (só dados necessários) |
| `/admin/defesa-planetaria/...` | administração Centauri (MFA) | Textos, campanhas, conteúdo, biblioteca, gamificação, certificados |

## Código

- `src/modules/planetary-defense/`: `rules.ts` (regras puras: situação, contagens, agrupamento, ranking), `campaigns.ts`, `content.ts`, `gamification.ts`, `certificates.ts`. Ação de permissão `planetary.manage` (administração Centauri), `planetary.member` e `planetary.campaign.apply` (conta).
- Tabelas `asteroid_*` em `supabase/migrations/20261213000200_defesa_planetaria.sql` (RLS ligado, sem acesso direto pelo navegador).
- Arquivos da Biblioteca no bucket `materials` (`defesa-planetaria/<id>/...`), imagens (capas, logos) no bucket `logos`, servidas por `/defesa-planetaria/imagem` só quando publicadas.
- PDF do certificado em `src/lib/pdf.ts` (`campaignCertificatePdf`).

## Como a administração opera uma campanha

1. **Campanhas → Nova campanha**: slug, título, datas de inscrição e da campanha, forma de inscrição. A situação muda sozinha pelas datas; use o ajuste manual só em exceções.
2. Cadastre o cronograma e as equipes. Aceite as inscrições feitas pelo site ou adicione participantes (o e-mail liga à conta, se existir).
3. Ao fim: **Validar participação** (individual ou todos os ativos) e **Concluir**; cada etapa dá o XP configurado uma única vez.
4. Registre detecções como preliminares e credite os participantes. XP só sai em **Validar detecção**.
5. **Emitir certificado** (individual ou em lote) só para participação validada. Revogar invalida o código.

## Regras de cuidado

- Não divulgar detecções como confirmadas; o texto padrão sempre diz "preliminares".
- XP e conquistas não são reconhecimento científico nem certificação da NASA ou da IASC.
- Menores (modo leitor) podem participar, mas nunca aparecem pelo nome no ranking ou em listas públicas.
- Logo da IASC: usado porque o Rodrigo o enviou; confirmar a autorização da marca antes de divulgar.
