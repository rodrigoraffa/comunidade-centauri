import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { ACCESS_LABELS, KIND_LABELS, listAllForAdmin, listReviewQueue, STATUS_LABELS } from "@/modules/library";

export const metadata: Metadata = { title: "Biblioteca e Makers" };

export default async function AdminLibraryPage() {
  const actor = await requireAdmin("material.approve");
  const db = getDb();
  const [queue, all] = await Promise.all([listReviewQueue(db, actor), listAllForAdmin(db, actor)]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Biblioteca e Makers</h1>
        <Link href="/biblioteca/novo" className="btn-primary">
          Novo material
        </Link>
      </div>
      <section className="space-y-2" aria-labelledby="revisao">
        <h2 id="revisao" className="text-lg font-semibold">
          Aguardando revisão ({queue.length})
        </h2>
        {queue.length === 0 ? (
          <p className="card text-slate-700">Nada para revisar.</p>
        ) : (
          <ul className="divide-y rounded-xl border border-slate-200 bg-white text-sm">
            {queue.map((q) => (
              <li key={q.id} className="p-3">
                <Link href={`/biblioteca/${q.slug}/editar`} className="link">
                  {q.title}
                </Link>{" "}
                <span className="text-slate-600">
                  · {KIND_LABELS[q.kind]} · enviado por {q.submitter ?? "—"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2" aria-labelledby="todos">
        <h2 id="todos" className="text-lg font-semibold">
          Todos os materiais
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b text-slate-600">
              <tr>
                <th scope="col" className="py-2 pr-4">
                  Título
                </th>
                <th scope="col" className="py-2 pr-4">
                  Tipo
                </th>
                <th scope="col" className="py-2 pr-4">
                  Situação
                </th>
                <th scope="col" className="py-2">
                  Acesso
                </th>
              </tr>
            </thead>
            <tbody>
              {all.map((m) => (
                <tr key={m.id} className="border-b last:border-0">
                  <td className="py-2 pr-4">
                    <Link href={`/biblioteca/${m.slug}/editar`} className="hover:underline">
                      {m.title}
                    </Link>
                    {m.featured ? <span className="ml-1 text-xs text-brand-700">(destaque)</span> : null}
                  </td>
                  <td className="py-2 pr-4">{KIND_LABELS[m.kind]}</td>
                  <td className="py-2 pr-4">{STATUS_LABELS[m.status]}</td>
                  <td className="py-2">{ACCESS_LABELS[m.access]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
