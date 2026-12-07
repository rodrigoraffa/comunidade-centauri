# Changelog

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
