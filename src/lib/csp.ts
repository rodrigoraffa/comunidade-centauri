/**
 * Política de conteúdo (CSP) com nonce por requisição (D-038).
 *
 * Só scripts que o próprio Next.js marca com o nonce da requisição rodam
 * ('strict-dynamic' deixa esses scripts carregarem os pedaços seguintes). Assim,
 * um script injetado na página por um invasor não executa. Estilos inline
 * continuam liberados: o React usa o atributo style e isso não executa código.
 *
 * O navegador não fala direto com o Supabase, com uma exceção: o envio de
 * arquivos da Biblioteca vai direto ao armazenamento com URL assinada (D-018),
 * por isso a origem do Supabase entra em connect-src.
 */
export function buildCsp(opts: { nonce: string; isDev: boolean; storageOrigin?: string }): string {
  const { nonce, isDev, storageOrigin } = opts;
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // Capas do blog e do podcast vêm dos sites de origem.
    "img-src 'self' data: blob: https:",
    "font-src 'self'",
    `connect-src 'self'${storageOrigin ? ` ${storageOrigin}` : ""}${isDev ? " ws:" : ""}`,
    // Áudio do CentauriCast tocado direto do servidor do podcast; vídeos só do YouTube (sem cookies).
    "media-src 'self' https:",
    "frame-src https://www.youtube-nocookie.com",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");
}

export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export function storageOriginFrom(url: string | undefined): string {
  try {
    return url ? new URL(url).origin : "";
  } catch {
    return "";
  }
}
