import Link from "next/link";
import { requireAdmin } from "@/modules/accounts/session";
import { can } from "@/modules/permissions";

const LINKS = [
  { href: "/admin", label: "Visão geral" },
  { href: "/admin/usuarios", label: "Usuários" },
  { href: "/admin/organizacoes", label: "Organizações" },
  { href: "/admin/organizacoes/solicitacoes", label: "Solicitações de organizações" },
  { href: "/admin/foruns", label: "Fóruns" },
  { href: "/admin/biblioteca", label: "Biblioteca" },
  { href: "/admin/conteudo", label: "Blog e podcast" },
  { href: "/admin/calendario", label: "Calendário" },
  { href: "/admin/apoiadores", label: "Membros Apoiadores" },
  { href: "/admin/paginas", label: "Páginas públicas" },
  { href: "/admin/planos", label: "Planos" },
  { href: "/admin/financeiro", label: "Financeiro" },
  { href: "/admin/suporte", label: "Chamados" },
  { href: "/admin/cursos", label: "Cursos e eventos" },
  { href: "/admin/selo", label: "Selo Centauri" },
  { href: "/admin/defesa-planetaria", label: "Defesa Planetária" },
];

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  // Guarda do painel: permissão + 2FA. Cada página e ação também verifica.
  const actor = await requireAdmin();
  const links = can(actor, "audit.read") ? [...LINKS, { href: "/admin/auditoria", label: "Auditoria" }] : LINKS;
  return (
    <div className="grid gap-6 md:grid-cols-[200px_1fr]">
      <nav aria-label="Painel administrativo" className="flex gap-2 overflow-x-auto md:flex-col">
        <p className="hidden text-xs font-semibold uppercase tracking-wider text-slate-600 md:block">Painel Centauri</p>
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="whitespace-nowrap rounded px-3 py-2 text-sm hover:bg-brand-50">
            {l.label}
          </Link>
        ))}
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
