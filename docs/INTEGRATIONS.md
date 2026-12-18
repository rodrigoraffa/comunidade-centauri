# Integrações externas

Nenhuma integração é considerada disponível antes de verificação técnica. Todas ficam atrás de adaptadores em `src/adapters/`.

| Integração | Situação (07/12/2026) | Detalhes |
| --- | --- | --- |
| Blog do Clube Centauri | Verificada | Site em Wix; feed RSS 2.0 em `https://www.clubecentauri.com.br/blog-feed.xml` (20 itens mais recentes; título, link, data, resumo, imagem; sem categoria/autor). Importação diária (Vercel Cron) e manual pelo painel; guardar resumo + link, não o texto completo; dedupe por `guid`. Arquivo completo (D-044, pedido do Rodrigo): mapa `blog-posts-sitemap.xml` (379 artigos em 12/12/2026) + metadados Open Graph de cada página (`og:title`, `og:description`, `og:image`, `article:published_time`), em lotes de 50; dedupe pelo link. |
| CentauriCast | Verificada | Spotify for Creators (Anchor); feed `https://anchor.fm/s/f84e6800/podcast/rss` (254 episódios em 12/12/2026, todos no feed; áudio, imagem, descrição, duração; sem temporada/número). Tocar áudio direto do host. Dedupe por `guid`, não por título (há títulos repetidos). |
| Calendário | Implementado (D-021) | Astronomy Engine (MIT) calcula Lua, estações, eclipses, oposições, elongações, conjunções e perigeu; chuvas de meteoros em lista própria (datas da IMO). Todos os municípios do IBGE ficam para depois. |
| Passagens da ISS | Implementado (D-029) | TLE público do CelesTrak (sem chave, cache de 6 h, política do CelesTrak: no máximo 1 download a cada 2 h); cálculo no navegador com satellite.js (MIT). |
| Mapa da trajetória da ISS | Implementado (D-051) | Blocos do OpenStreetMap (`tile.openstreetmap.org`, gratuito, atribuição obrigatória, uso leve) com Leaflet (BSD-2); só carrega quando a pessoa abre o mapa. |
| Armazenamento | Implementado (D-019) | Supabase Storage, baldes privados `materials`, `tickets` e `seal`, adaptador `src/adapters/storage`. |
| PDF | Implementado (Fase 6) | Biblioteca pdf-lib (MIT, gratuita), gerada no servidor em `src/lib/pdf.ts`: relatório do assistente e certificados. Sem serviço externo. |
| E-mail | Pendente | Recomendado Resend Free (3.000/mês, 100/dia). |
| Pagamentos | Simulador (D-022) | Adaptador `src/adapters/payments`; só o simulador existe. Provedor real pendente (recomendado Asaas, alternativa Efí); só sandbox até o CNPJ. Ao ligar um provedor: implementar a interface, criar a rota de webhook com validação de assinatura e testar em sandbox. |
| WhatsApp | Adiado | WhatsApp Business Platform oficial, após lançamento. |
