import type { Metadata, Viewport } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/barlow-condensed/latin-800.css";
import "./globals.css";

/**
 * Todas as páginas dependem da sessão (o cabeçalho mostra quem está logado) e do
 * banco: renderizar sempre na requisição. Assim o `next build` (Vercel) não precisa
 * de banco nem de segredos.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Comunidade Centauri", template: "%s · Comunidade Centauri" },
  description:
    "Plataforma do Clube de Astronomia Centauri para clubes científicos, escolas, professores e grupos de estudo.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1e2045",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <a
          href="#conteudo"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-brand-900"
        >
          Pular para o conteúdo
        </a>
        <SiteHeader />
        <main id="conteudo" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
