-- Logo das organizações (grupos, equipes, grupos de estudo, clubes e escolas).
-- Pedido do Rodrigo em 10/12/2026 (D-033). O arquivo fica no bucket privado
-- `logos`; a página do site entrega a imagem depois de conferir se a organização
-- pode ser vista por quem pede.

alter table public.organizations
  add column logo_path text
    check (logo_path is null or logo_path ~ '^org-logos/[0-9a-f-]{36}\.(png|jpg|webp)$');

-- Logos: bucket privado, até 1 MB, só PNG, JPEG e WebP (SVG fica de fora: pode conter script).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', false, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
