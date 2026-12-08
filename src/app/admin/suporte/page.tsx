import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { CATEGORY_LABELS, listTicketsForAdmin, STATUS_LABELS, ticketCode, type TicketStatus } from "@/modules/support";

export const metadata: Metadata = { title: "Chamados" };

const FILTERS: { value: string; label: string }[] = [
  { value: "active", label: "Em aberto" },
  { value: "mine", label: "Comigo" },
  { value: "resolved", label: "Resolvidos" },
  { value: "closed", label: "Encerrados" },
  { value: "all", label: "Todos" },
];

const fmt = (d: Date) =>
  d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function SupportAdminPage({ searchParams }: PageProps<"/admin/suporte">) {
  const actor = await requireAdmin("ticket.manage");
  const sp = await searchParams;
  const filter = typeof sp.filtro === "string" && FILTERS.some((f) => f.value === sp.filtro) ? sp.filtro : "active";
  const rows = await listTicketsForAdmin(getDb(), actor, {
    status:
      filter === "all" || filter === "mine" ? (filter === "mine" ? "active" : undefined) : (filter as TicketStatus),
    mine: filter === "mine",
  });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Chamados</h1>
      <nav aria-label="Filtros" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={`/admin/suporte?filtro=${f.value}`}
            aria-current={f.value === filter ? "page" : undefined}
            className={`rounded px-3 py-1 text-sm ${f.value === filter ? "bg-brand-700 text-white" : "bg-slate-100"}`}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="card">Nenhum chamado.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map(({ ticket: t, ownerName }) => (
            <li key={t.id} className="card flex flex-wrap items-center justify-between gap-2">
              <div>
                <Link href={`/suporte/${t.id}`} className="link font-semibold">
                  {ticketCode(t.number)} · {t.subject}
                </Link>
                <p className="text-sm text-slate-600">
                  {CATEGORY_LABELS[t.category]} · {ownerName ?? "—"} · {fmt(t.updatedAt)}
                </p>
              </div>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-sm">{STATUS_LABELS[t.status]}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
