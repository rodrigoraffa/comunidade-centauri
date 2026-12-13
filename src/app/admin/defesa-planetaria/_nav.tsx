import Link from "next/link";

const LINKS = [
  { href: "/admin/defesa-planetaria", label: "Visão geral e textos" },
  { href: "/admin/defesa-planetaria/campanhas", label: "Campanhas" },
  { href: "/admin/defesa-planetaria/conteudo", label: "Vídeos e plataformas" },
  { href: "/admin/defesa-planetaria/biblioteca", label: "Biblioteca do Pesquisador" },
  { href: "/admin/defesa-planetaria/gamificacao", label: "XP, conquistas e atividades" },
  { href: "/admin/defesa-planetaria/certificados", label: "Certificados" },
];

/** Atalhos entre as telas da Defesa Planetária no painel. */
export function PdNav() {
  return (
    <nav aria-label="Defesa Planetária no painel" className="flex flex-wrap gap-2 text-sm">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className="rounded-full border border-slate-300 px-3 py-1 hover:bg-brand-50">
          {l.label}
        </Link>
      ))}
      <Link href="/defesa-planetaria" className="rounded-full px-3 py-1 underline underline-offset-2">
        Ver a página pública
      </Link>
    </nav>
  );
}
