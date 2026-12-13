-- Imagem de capa (16:9) de cursos e eventos, D-048. Fica no bucket privado `logos`
-- (PNG, JPEG ou WebP até 1 MB, conferida e sem metadados) e é servida por /cursos/<endereço>/capa.
alter table public.offerings
  add column cover_path text check (cover_path is null or cover_path ~ '^org-logos/[A-Za-z0-9._-]+$');
