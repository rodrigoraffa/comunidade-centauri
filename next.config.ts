import type { NextConfig } from "next";

/**
 * Cabeçalhos de segurança. A política de conteúdo (CSP) é montada a cada
 * requisição em src/proxy.ts, com nonce (D-038); ver src/lib/csp.ts.
 */
const securityHeaders = [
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
  async redirects() {
    return [
      // D-042: assinatura só pelo Instagram. /apoiador continua como página principal.
      { source: "/assinar", destination: "/apoiador", permanent: false },
      { source: "/assinar/entrar", destination: "/apoiador/entrar", permanent: false },
      // Sem cobrança no site: vitrine e contratação antigas levam aos planos.
      // /filiacao/recibo continua (comprovantes já emitidos).
      { source: "/filiacao", destination: "/planos", permanent: false },
      { source: "/filiacao/contratar/:path*", destination: "/planos", permanent: false },
      { source: "/filiacao/pagamento/:path*", destination: "/planos", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
