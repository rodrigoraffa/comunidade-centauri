# Segurança, privacidade e LGPD

Regras para menores **programadas e desligadas** (D-045) até a revisão jurídica do pacote https://claude.ai/artifact/WuuZGuSWZNCwrAtXar6Msg. Até a chave `minors_signup` ser ligada, o beta aceita apenas maiores de 18 anos.

## Menores de idade (D-045, atrás da chave)
- Toda conta de menor de 18 anos nasce parada (`pending_guardian`) e só funciona depois da aprovação de um responsável que entra com o e-mail informado pelo menor (e confirmado no Supabase). Aprovação, recusa e retirada ficam em `consents` (`guardian_consent`, com versão do texto) e na auditoria com sensibilidade restrita.
- Dados do menor: apelido, e-mail, senha (hash), data de nascimento, e-mail do responsável e o registro do consentimento. Tabela `minor_accounts` sem acesso pela API pública.
- Perfil de menor sempre oculto (gatilho `profiles_minor_private`). Modo leitor: o menor não publica nem cria nada, não pede entrada em organizações, não compra. Idade mínima na chave (`min_age`, 16 por decisão do Rodrigo até a revisão jurídica).
- O responsável acompanha e retira a aprovação em `/conta/responsavel`.

## Segurança técnica
- Senhas com hash forte (gerenciado pelo Supabase Auth); 2FA obrigatório para administradores Centauri.
- Autorização em camada única no servidor; testes por papel.
- Proteção contra CSRF, XSS (sanitização do texto dos fóruns), injeção SQL (consultas parametrizadas); cabeçalhos de segurança.
- Limite de requisições em login, cadastro, denúncia e upload.
- Uploads: tipos permitidos, verificação de conteúdo, limite de tamanho, bucket privado com URLs assinadas, remoção de metadados de localização em fotos.
- Segredos só em variáveis de ambiente; varredura de segredos ativada no GitHub.
- `audit_log` somente inserção para ações administrativas, mudanças de permissão, acesso a dados financeiros e exportações.
- Webhooks de pagamento com assinatura verificada; nenhum dado de cartão no servidor.

## Privacidade
- Coleta mínima: nome, e-mail, município, vínculo; data de nascimento só para identificar menores.
- Perfis de menores ocultos do público por padrão; páginas de clube mostram só adultos responsáveis.
- Fotos de estudantes só com autorização de imagem registrada.
- Sem mensagens privadas na primeira versão. Denúncia em todo conteúdo.
- Exportação e exclusão de dados pelo próprio usuário; prazos de retenção documentados.
- Localização: guardar município, não coordenadas. Na página de passagens da ISS (D-029) a localização do aparelho só é lida quando a pessoa clica, é arredondada a ~1 km e usada só no navegador: não vai ao servidor nem fica guardada. Se a pessoa abrir o mapa de uma passagem (D-051), o navegador baixa do OpenStreetMap as imagens da região mostrada, sem as coordenadas.

## Backup (custo zero)
- Supabase Free não tem backup: `pg_dump` diário via GitHub Actions, criptografado, enviado ao Cloudflare R2 Free; retenção de 30 dias.
- Teste de restauração trimestral registrado em `TESTING.md`.

## Documentos jurídicos (revisão jurídica obrigatória antes do lançamento)
Termos de uso, política de privacidade, política de cookies, regras de convivência, política de moderação, política de imagens, procedimento de solicitação e exclusão de dados.

## Implementado na Fase 2
- 2FA (TOTP) obrigatório para o painel; confirmação de e-mail; senha mín. 8 com letras e números; respostas que não revelam se um e-mail tem conta.
- Autorização no servidor em toda página e ação do painel; RLS ligada em todas as tabelas, sem escrita pela API pública.
- Cabeçalhos: CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- Redirecionamento pós-login só para caminhos internos.
- Limites de requisição: os do Supabase Auth (cadastro, e-mails) e, desde 10/12/2026, limite próprio de login errado: 5 por e-mail e 20 por IP em 15 minutos (D-038).

## Revisão de 10/12/2026 (D-038)
- CSP com nonce por requisição e `'strict-dynamic'` (montada em `src/proxy.ts`); scripts inline sem nonce não rodam.
- `search_path` fixo em todas as funções do esquema `public`; teste de integração impede funções novas sem ele.
- Supabase (produção): senha mínima 8; troca de senha exige login recente; confirmação de e-mail ligada; login anônimo e vinculação manual desligados.
- Fora por custo: bloqueio de senhas vazadas (plano Pro). Aviso aceito: extensão `citext` no esquema `public`.
- Auditoria: login, troca de senha, ativação de 2FA, edição de perfil, bloqueio/desbloqueio, papéis globais.
