# Roadmap

| Fase | Escopo | Situação |
| --- | --- | --- |
| 1. Descoberta | Requisitos, arquitetura, modelo de dados, permissões, custos, riscos | Concluída (arquitetura aprovada em 07/12/2026) |
| 2. Fundação | Estrutura do projeto, autenticação, banco, permissões, layout, painel inicial, CI, testes básicos | Concluída |
| 3. Comunidade | Perfis, organizações, clubes, grupos, participantes, fóruns, moderação, notificações | Concluída |
| 4. Conteúdo | Biblioteca, Makers, páginas públicas, blog, CentauriCast, calendário | Concluída |
| 5. Filiações | Planos, contratação, pagamentos (sandbox), validade, renovação, painel financeiro, chamados | Concluída |
| 6. Formação | Assistente de clubes, PDF, Selo, cursos, certificados | Implementada, em revisão (PR da Fase 6) |
| 7. Beta | 5 a 10 escolas convidadas, feedback estruturado | Não iniciada |
| 8. Lançamento | Revisão de segurança, termos, liberação gradual | Não iniciada |

## Pontos de aprovação

- **G1** (antes da Fase 2): arquitetura, tecnologia, equipe e orçamento — aprovado em 07/12/2026.
- **G2** (antes da Fase 5 com cobrança real): provedor de pagamento, preços, benefícios, CNPJ.
- **G3** (antes do beta): domínio, termos de uso e política de privacidade revisados juridicamente.
- **G4** (antes do lançamento): resultados do beta aprovados e problemas críticos corrigidos.

## Fase 3 — situação

Feito: organizações (grupos, escolas com aprovação, clubes), participantes e convites por link, fóruns públicos e internos, denúncias e moderação conforme a política aprovada, notificações internas, perfis reservados, telas do painel para escolas e fóruns.

Depende do Rodrigo:
Nada: D-015 aprovada, Rodrigo modera no beta e autorizou mesclar o PR da Fase 3 com o CI verde.

Fica para depois: envio de e-mails (provedor pendente), recurso pela Central de Suporte (Fase 5), fóruns internos para organizações filiadas (dependem das filiações, Fase 5), relatório semestral de transparência.

## Fase 4 — situação

Feito: Biblioteca e Makers com envio e revisão (D-018), arquivos privados com conferência e link temporário (D-019), blog e CentauriCast por feed (D-020), calendário astronômico (D-021), página inicial com conteúdo.

Depende do Rodrigo: na homologação, configurar `SUPABASE_SECRET_KEY`, `CRON_SECRET`, `BLOG_FEED_URL` e `PODCAST_FEED_URL` (ver DEPLOYMENT.md).

Fica para depois: satélites e previsão do tempo no calendário, todos os municípios do IBGE, download de material exclusivo (depende das filiações, Fase 5), histórico antigo do blog.

## Fase 5 — situação

Feito: planos com aprovação do superadministrador, contratação e renovação com pagamento simulado, validade e avisos, direitos ligados à filiação, painel financeiro com relatório, Central de Suporte (D-022 a D-024).

Depende do Rodrigo: preços e benefícios (cadastrar e aprovar os planos no painel), escolha do provedor de pagamento, CNPJ para cobrança real. Na homologação, configurar `PAYMENTS_PROVIDER=simulated` para testar.

Fica para depois: provedor real e webhook, boleto e nota fiscal para escolas públicas, envio de avisos por e-mail (provedor de e-mail pendente), desconto e cupom.

## Fase 6 — situação

Feito: assistente de criação de clubes com PDF (D-025), cursos e eventos com inscrição, presença e certificados validáveis (D-026), estrutura completa do Selo Centauri (D-027).

Depende do Rodrigo: aprovar os critérios do Selo (proposta https://claude.ai/artifact/T6TV1pAZ5uqVxXUoRnFFEh) e cadastrá-los no painel em /admin/selo/criterios; marcar avaliadores; aprovar preços de cursos pagos, se houver.

Fica para depois: avaliadores externos (professores convidados), certificados com assinatura digital, cursos com aulas gravadas dentro da plataforma, envio de certificados por e-mail.

## Próximos passos (Fase 7)

Beta com 5 a 10 escolas convidadas. Exige antes: critérios do Selo aprovados, provedor de e-mail, termos e política revisados, domínio.
