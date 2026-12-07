# Integrações externas

Nenhuma integração é considerada disponível antes de verificação técnica. Todas ficam atrás de adaptadores em `src/adapters/`.

| Integração | Situação (07/12/2026) | Detalhes |
| --- | --- | --- |
| Blog do Clube Centauri | Verificada | Site em Wix; feed RSS 2.0 em `https://www.clubecentauri.com.br/blog-feed.xml` (20 itens mais recentes; título, link, data, resumo, imagem; sem categoria/autor). Importar a cada 6 h; guardar resumo + link, não o texto completo; dedupe por `guid`. Histórico antigo: importação única pelo sitemap, com autorização. |
| CentauriCast | Verificada | Spotify for Creators (Anchor); feed `https://anchor.fm/s/f84e6800/podcast/rss` (≥ 34 episódios; áudio, imagem, descrição, duração; sem temporada/número). Tocar áudio direto do host. Dedupe por `guid`, não por título (há títulos repetidos). |
| Calendário | Proposta | Astronomy Engine (MIT, ±1 arcmin) para Lua, eclipses, conjunções, nascer/ocaso; chuvas de meteoros cadastradas a partir da IMO; satélites com TLE do CelesTrak (no máximo a cada 2 h) + satellite.js; municípios do IBGE. |
| E-mail | Pendente | Recomendado Resend Free (3.000/mês, 100/dia). |
| Pagamentos | Pendente | Recomendado Asaas (alternativa Efí). Só sandbox até o CNPJ. |
| WhatsApp | Adiado | WhatsApp Business Platform oficial, após lançamento. |
