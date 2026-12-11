import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { HISTORY_EVENT_LABELS, supporterHistory } from "@/modules/supporters";

export const metadata: Metadata = { title: "Histórico do Membro Apoiador" };

const dateFmt = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export default async function SupporterHistoryPage({ params }: PageProps<"/admin/apoiadores/[id]">) {
  const actor = await requireAdmin("supporters.manage");
  const { id } = await params;
  const items = await supporterHistory(getDb(), actor, id);
  return (
    <div className="space-y-4">
      <Link href="/admin/apoiadores" className="link text-sm">
        Voltar para Membros Apoiadores
      </Link>
      <h1 className="text-2xl font-bold">Histórico da vinculação</h1>
      {items.length === 0 ? <p className="text-sm text-slate-600">Sem registros.</p> : null}
      <ol className="space-y-2">
        {items.map((h, i) => (
          <li key={i} className="card text-sm">
            <p className="font-semibold">
              {HISTORY_EVENT_LABELS[h.event]} · {dateFmt.format(h.occurredAt)}
            </p>
            <p className="text-slate-600">{h.actorName ? `Por ${h.actorName}` : "Pela rotina automática"}</p>
            {h.reason ? <p>{h.reason}</p> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
