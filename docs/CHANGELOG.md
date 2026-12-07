# Changelog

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
