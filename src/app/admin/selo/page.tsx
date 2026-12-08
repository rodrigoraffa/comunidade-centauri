import type { Metadata } from "next";
import Link from "next/link";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { formatDay } from "@/modules/courses";
import { can } from "@/modules/permissions";
import {
  activeSealVersion,
  APPLICATION_STATUS_LABELS,
  evaluatorCandidates,
  listApplicationsForAdmin,
  listEvaluators,
} from "@/modules/seal";
import { evaluatorAction } from "./actions";

export const metadata: Metadata = { title: "Selo Centauri" };

export default async function SealAdminPage() {
  const actor = await requireAdmin("seal.manage");
  const db = getDb();
  const manageEvaluators = can(actor, "seal.evaluators.manage");
  const [apps, evaluators, candidates, version] = await Promise.all([
    listApplicationsForAdmin(db, actor),
    listEvaluators(db, actor),
    manageEvaluators ? evaluatorCandidates(db, actor) : Promise.resolve([]),
    activeSealVersion(db),
  ]);
  const designated = new Set(evaluators.map((e) => e.userId));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Selo Centauri</h1>
          <p className="text-slate-700">
            {version
              ? `Critérios em vigor: ${version.title}.`
              : "Nenhuma versão de critérios aprovada: as escolas ainda não podem pedir avaliação."}
          </p>
        </div>
        <Link href="/admin/selo/criterios" className="btn-secondary">
          Critérios
        </Link>
      </div>

      <section className="card space-y-2" aria-labelledby="pedidos">
        <h2 id="pedidos" className="text-lg font-semibold">
          Pedidos ({apps.length})
        </h2>
        {apps.length === 0 ? (
          <p>Nenhum pedido enviado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-1 pr-3">Escola</th>
                  <th className="py-1 pr-3">Situação</th>
                  <th className="py-1 pr-3">Enviado</th>
                  <th className="py-1 pr-3">Avaliações</th>
                  <th className="py-1">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((a) => (
                  <tr key={a.id} className="border-b border-slate-100">
                    <td className="py-1 pr-3">
                      <Link href={`/selo/pedido/${a.id}`} className="link">
                        {a.school}
                      </Link>
                    </td>
                    <td className="py-1 pr-3">{APPLICATION_STATUS_LABELS[a.status]}</td>
                    <td className="py-1 pr-3">{a.submittedAt ? formatDay(a.submittedAt) : "—"}</td>
                    <td className="py-1 pr-3">
                      {a.submittedReviews} de {a.reviews}
                    </td>
                    <td className="py-1">{a.decidedAt ? `${a.level ?? "sem Selo"} (${a.score})` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card space-y-2" aria-labelledby="avaliadores">
        <h2 id="avaliadores" className="text-lg font-semibold">
          Avaliadores designados
        </h2>
        {evaluators.length === 0 ? <p>Nenhum avaliador designado.</p> : null}
        <ul className="space-y-1">
          {evaluators.map((e) => (
            <li key={e.userId} className="flex flex-wrap items-center gap-2">
              {e.name}
              {manageEvaluators ? (
                <InlineAction
                  action={evaluatorAction}
                  fields={{ userId: e.userId, designate: "false" }}
                  label="Remover"
                  variant="danger"
                />
              ) : null}
            </li>
          ))}
        </ul>
        {manageEvaluators ? (
          <>
            <h3 className="pt-2 font-semibold">Designar</h3>
            <p className="text-sm text-slate-600">
              Só pessoas da administração Centauri. O conflito de interesse é conferido a cada pedido.
            </p>
            <ul className="space-y-1">
              {candidates
                .filter((c) => !designated.has(c.userId))
                .map((c) => (
                  <li key={c.userId} className="flex flex-wrap items-center gap-2">
                    {c.name}
                    <InlineAction
                      action={evaluatorAction}
                      fields={{ userId: c.userId, designate: "true" }}
                      label="Designar avaliador"
                    />
                  </li>
                ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-slate-600">Só o superadministrador designa avaliadores.</p>
        )}
      </section>
    </div>
  );
}
