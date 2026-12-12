import type { Metadata } from "next";
import Link from "next/link";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { listOrganizationsForAdmin } from "@/modules/admin";
import { listPendingSchools, ORGANIZATION_TYPE_LABELS } from "@/modules/organizations";
import { can } from "@/modules/permissions";
import { reviewSchoolAction, setSuperclubAction } from "../actions";

export const metadata: Metadata = { title: "Organizações" };

const STATUS: Record<string, string> = { pending: "Em análise", active: "Ativa", rejected: "Recusada" };
const VISIBILITY: Record<string, string> = { public: "Pública", members: "Participantes", private: "Privada" };

export default async function AdminOrganizationsPage() {
  const actor = await requireAdmin();
  const db = getDb();
  const [orgs, pending] = await Promise.all([listOrganizationsForAdmin(db, actor), listPendingSchools(db, actor)]);
  // Superclube (D-034): só o superadministrador escolhe, e só pode haver um.
  const canAssignSuperclub = can(actor, "organization.superclub.assign");
  const hasSuperclub = orgs.some((o) => o.type === "superclub");
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Organizações</h1>
      <p className="text-sm text-slate-700">
        Clubes, equipes, grupos e escolas novos entram pelas{" "}
        <Link href="/admin/organizacoes/solicitacoes" className="link">
          solicitações de organizações
        </Link>{" "}
        (D-043). Os pedidos de escola abaixo são do processo antigo.
      </p>

      <section className="space-y-3" aria-labelledby="pendentes">
        <h2 id="pendentes" className="text-lg font-semibold">
          Escolas aguardando aprovação ({pending.length})
        </h2>
        <p className="text-sm text-slate-700">
          Confira o código INEP no Catálogo de Escolas do INEP e, se possível, confirme com a escola que quem pediu é da
          equipe gestora (proposta D-015).
        </p>
        {pending.length === 0 ? (
          <p className="card text-slate-700">Nenhum pedido pendente.</p>
        ) : (
          <ul className="space-y-3">
            {pending.map((s) => (
              <li key={s.id} className="card space-y-2">
                <p className="font-semibold">{s.name}</p>
                <p className="text-sm text-slate-700">
                  INEP: {s.inepCode ?? "não informado"} · Município IBGE: {s.municipalityIbge ?? "não informado"} ·
                  Pedido por {s.requester ?? "—"} em{" "}
                  {s.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                </p>
                <div className="flex flex-wrap gap-2">
                  <InlineAction
                    action={reviewSchoolAction}
                    fields={{ organizationId: s.id, approve: "true" }}
                    label="Aprovar"
                    variant="primary"
                  />
                  <InlineAction
                    action={reviewSchoolAction}
                    fields={{ organizationId: s.id, approve: "false" }}
                    label="Recusar"
                    variant="danger"
                  >
                    <label className="sr-only" htmlFor={`note-${s.id}`}>
                      Motivo da recusa de {s.name}
                    </label>
                    <input
                      id={`note-${s.id}`}
                      name="note"
                      required
                      maxLength={1000}
                      placeholder="Motivo da recusa"
                      className="input w-56 py-1 text-sm"
                    />
                  </InlineAction>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="todas">
        <h2 id="todas" className="text-lg font-semibold">
          Todas as organizações
        </h2>
        {orgs.length === 0 ? (
          <p className="card text-slate-700">Nenhuma organização cadastrada ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b text-slate-600">
                <tr>
                  <th scope="col" className="py-2 pr-4">
                    Nome
                  </th>
                  <th scope="col" className="py-2 pr-4">
                    Tipo
                  </th>
                  <th scope="col" className="py-2 pr-4">
                    Situação
                  </th>
                  <th scope="col" className="py-2 pr-4">
                    Visibilidade
                  </th>
                  {canAssignSuperclub ? (
                    <th scope="col" className="py-2">
                      Superclube
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {orgs.map((o) => (
                  <tr key={o.id} className="border-b last:border-0">
                    <td className="py-2 pr-4 font-medium">
                      <Link href={`/o/${o.slug}`} className="hover:underline">
                        {o.name}
                      </Link>
                    </td>
                    <td className="py-2 pr-4">{ORGANIZATION_TYPE_LABELS[o.type]}</td>
                    <td className="py-2 pr-4">{STATUS[o.status] ?? o.status}</td>
                    <td className="py-2 pr-4">{VISIBILITY[o.visibility] ?? o.visibility}</td>
                    {canAssignSuperclub ? (
                      <td className="py-2">
                        {o.type === "superclub" ? (
                          <InlineAction
                            action={setSuperclubAction}
                            fields={{ organizationId: o.id, superclub: "false" }}
                            label="Desfazer Superclube"
                            variant="danger"
                          />
                        ) : o.type === "independent_group" && o.status === "active" && !hasSuperclub ? (
                          <InlineAction
                            action={setSuperclubAction}
                            fields={{ organizationId: o.id, superclub: "true" }}
                            label="Tornar Superclube"
                          />
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
