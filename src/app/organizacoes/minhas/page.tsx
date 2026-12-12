import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { myRequests, REQUEST_STATUS_LABELS } from "@/modules/organization-requests";
import { listMyOrganizations, ORGANIZATION_TYPE_LABELS, ROLE_LABELS } from "@/modules/organizations";

export const metadata: Metadata = { title: "Minhas organizações" };

const STATUS: Record<string, string> = { pending: "Pedido em análise", active: "", invited: "Convidado" };
const ORG_STATUS: Record<string, string> = { pending: "Escola aguardando aprovação", rejected: "Cadastro recusado" };

export default async function MyOrganizationsPage() {
  const actor = await requireUser("/organizacoes/minhas");
  const db = getDb();
  const [rows, requests] = await Promise.all([listMyOrganizations(db, actor), myRequests(db, actor)]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Minhas organizações</h1>
        <Link href="/cadastrar-organizacao" className="btn-primary">
          Cadastrar minha organização
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="card text-slate-700">
          Você ainda não participa de nenhuma organização.{" "}
          <Link href="/organizacoes" className="link">
            Encontre escolas, clubes e grupos
          </Link>
          .
        </p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="card flex flex-wrap items-center justify-between gap-2">
              <div>
                <Link href={`/o/${r.slug}`} className="font-semibold hover:underline">
                  {r.name}
                </Link>
                <p className="text-sm text-slate-700">
                  {ORGANIZATION_TYPE_LABELS[r.type]} · {ROLE_LABELS[r.role]}
                  {STATUS[r.status] ? ` · ${STATUS[r.status]}` : ""}
                  {ORG_STATUS[r.orgStatus] ? ` · ${ORG_STATUS[r.orgStatus]}` : ""}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {requests.length > 0 ? (
        <section className="space-y-2" aria-labelledby="solicitacoes">
          <h2 id="solicitacoes" className="text-xl font-semibold">
            Minhas solicitações de cadastro
          </h2>
          <ul className="space-y-2">
            {requests.map((q) => (
              <li key={q.id} className="card space-y-1">
                <p className="font-semibold">
                  {q.status === "awaiting_form" || q.status === "changes_requested" ? (
                    <Link href={`/cadastrar-organizacao/solicitacao/${q.id}`} className="hover:underline">
                      {q.orgName}
                    </Link>
                  ) : (
                    q.orgName
                  )}
                </p>
                <p className="text-sm text-slate-700">{REQUEST_STATUS_LABELS[q.status]}</p>
                {q.status === "changes_requested" && q.changesMessage ? (
                  <p className="whitespace-pre-line text-sm text-amber-900">
                    Ajustes pedidos: {q.changesMessage} Abra a solicitação para corrigir.
                  </p>
                ) : null}
                {q.status === "rejected" && q.decisionNote ? (
                  <p className="whitespace-pre-line text-sm text-slate-700">Motivo: {q.decisionNote}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
