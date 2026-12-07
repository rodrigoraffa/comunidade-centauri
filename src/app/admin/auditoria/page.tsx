import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { displayNames } from "@/modules/admin";
import { listAudit } from "@/modules/audit";
import { decide } from "@/modules/permissions";

export const metadata: Metadata = { title: "Auditoria" };

const fmt = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "America/Sao_Paulo",
});
const PAGE = 50;

export default async function AuditPage({ searchParams }: PageProps<"/admin/auditoria">) {
  const actor = await requireAdmin("audit.read");
  const { antes } = await searchParams;
  const beforeId = typeof antes === "string" ? Number(antes) || undefined : undefined;
  const db = getDb();
  const rows = await listAudit(db, actor, { limit: PAGE, beforeId });
  const names = await displayNames(
    db,
    rows.flatMap((r) => [r.actorId ?? "", r.targetType === "user" ? (r.targetId ?? "") : ""]),
  );
  const partial = decide(actor, "audit.read").scope === "partial";
  const last = rows.at(-1);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Auditoria</h1>
      {partial ? (
        <p className="text-sm text-slate-600">
          Você vê os registros não restritos. Mudanças de papéis globais só aparecem para superadministradores.
        </p>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b text-slate-600">
            <tr>
              <th scope="col" className="py-2 pr-4">
                Quando
              </th>
              <th scope="col" className="py-2 pr-4">
                Quem
              </th>
              <th scope="col" className="py-2 pr-4">
                Ação
              </th>
              <th scope="col" className="py-2 pr-4">
                Alvo
              </th>
              <th scope="col" className="py-2">
                Detalhes
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b align-top last:border-0">
                <td className="whitespace-nowrap py-2 pr-4">{fmt.format(r.occurredAt)}</td>
                <td className="py-2 pr-4">{r.actorId ? (names.get(r.actorId) ?? "conta excluída") : "sistema"}</td>
                <td className="py-2 pr-4 font-mono text-xs">{r.action}</td>
                <td className="py-2 pr-4">
                  {r.targetType === "user" && r.targetId ? (names.get(r.targetId) ?? r.targetId) : (r.targetId ?? "—")}
                </td>
                <td className="py-2 font-mono text-xs">
                  {Object.keys(r.details).length ? JSON.stringify(r.details) : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === PAGE && last ? (
        <Link className="link text-sm" href={`/admin/auditoria?antes=${last.id}`}>
          Registros anteriores
        </Link>
      ) : null}
    </div>
  );
}
