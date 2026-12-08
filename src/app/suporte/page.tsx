import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { CATEGORY_LABELS, listMyTickets, STATUS_LABELS, ticketCode } from "@/modules/support";

export const metadata: Metadata = { title: "Central de Suporte", robots: { index: false } };

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "medium" });

export default async function SupportPage() {
  const actor = await requireUser("/suporte");
  const list = await listMyTickets(getDb(), actor);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Central de Suporte</h1>
          <p className="text-slate-700">
            Dúvidas, problemas, filiações, parcerias: abra um chamado e acompanhe por aqui.
          </p>
        </div>
        <Link href="/suporte/novo" className="btn-primary">
          Abrir chamado
        </Link>
      </div>
      {list.length === 0 ? (
        <p className="card">Você ainda não abriu chamados.</p>
      ) : (
        <ul className="space-y-2">
          {list.map((t) => (
            <li key={t.id} className="card flex flex-wrap items-center justify-between gap-2">
              <div>
                <Link href={`/suporte/${t.id}`} className="link font-semibold">
                  {ticketCode(t.number)} · {t.subject}
                </Link>
                <p className="text-sm text-slate-600">
                  {CATEGORY_LABELS[t.category]} · atualizado em {fmt(t.updatedAt)}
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
