import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-slate-200 bg-slate-50 text-sm text-slate-700">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 sm:flex-row sm:items-center sm:justify-between">
        <p>Comunidade Centauri · uma iniciativa do Clube de Astronomia Centauri</p>
        <nav aria-label="Rodapé" className="flex flex-wrap gap-4">
          <Link href="/planos" className="link">
            Planos
          </Link>
          <Link href="/assistente" className="link">
            Crie seu clube de astronomia
          </Link>
          <Link href="/selo" className="link">
            Selo Centauri
          </Link>
          <Link href="/certificados" className="link">
            Validar certificado
          </Link>
          <Link href="/suporte" className="link">
            Suporte
          </Link>
          <Link href="/blog" className="link">
            Blog
          </Link>
          <Link href="/podcast" className="link">
            CentauriCast
          </Link>
          <Link href="/links" className="link">
            Links do Clube
          </Link>
          <Link href="/moderacao/politica" className="link">
            Política de moderação
          </Link>
          <Link href="/termos" className="link">
            Termos de uso
          </Link>
          <Link href="/privacidade" className="link">
            Privacidade
          </Link>
        </nav>
      </div>
    </footer>
  );
}
