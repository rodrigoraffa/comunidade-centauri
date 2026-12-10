import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Cabeçalhos de segurança. O navegador não fala direto com o Supabase: login,
 * cadastro e dados passam pelo servidor da aplicação. A única exceção é o envio
 * de arquivos da Biblioteca, feito direto ao armazenamento com URL assinada de
 * uso único (D-018), por isso a origem do Supabase entra em connect-src.
 */
const storageOrigin = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";
  } catch {
    return "";
  }
})();

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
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

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // Localização liberada só para o próprio site (página de passagens da ISS; o cálculo é local).
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // Cache Components desligado nesta fase: quase todas as páginas dependem da sessão.
  // Ver docs/DECISIONS.md (D-008).
  cacheComponents: false,
  poweredByHeader: false,
  experimental: {
    // Logos de organização (até 1 MB) vão no próprio formulário; folga para os demais campos (D-033).
    serverActions: { bodySizeLimit: "2mb" },
  },
  turbopack: {
    // satellite.js: só a versão JavaScript (ver src/lib/empty-module.ts).
    resolveAlias: {
      "#wasm-single-thread": "./src/lib/empty-module.ts",
      "#wasm-multi-thread": "./src/lib/empty-module.ts",
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
