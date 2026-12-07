# Segurança, privacidade e LGPD

Regras para menores ainda **pendentes de análise jurídica**. Até lá, o beta aceita apenas maiores de 18 anos.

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
- Localização: guardar município, não coordenadas.

## Backup (custo zero)
- Supabase Free não tem backup: `pg_dump` diário via GitHub Actions, criptografado, enviado ao Cloudflare R2 Free; retenção de 30 dias.
- Teste de restauração trimestral registrado em `TESTING.md`.

## Documentos jurídicos (revisão jurídica obrigatória antes do lançamento)
Termos de uso, política de privacidade, política de cookies, regras de convivência, política de moderação, política de imagens, procedimento de solicitação e exclusão de dados.
