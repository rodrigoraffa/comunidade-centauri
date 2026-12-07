import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { KIND_LABELS, listMySubmissions, STATUS_LABELS } from "@/modules/library";

export const metadata: Metadata = { title: "Meus envios" };

export default async function MySubmissionsPage() {
  const actor = await requireUser("/biblioteca/meus");
  const rows = await listMySubmissions(getDb(), actor);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Meus envios</h1>
      {rows.length === 0 ? (
        <p className="card text-slate-700">Você ainda não enviou materiais.</p>
      ) : (
        <ul className="divide-y rounded-xl border border-slate-200 bg-white">
          {rows.map((r) => (
            <li key={r.id} className="space-y-1 p-4">
              <Link href={`/biblioteca/${r.slug}/editar`} className="font-medium hover:underline">
                {r.title}
              </Link>
              <p className="text-sm text-slate-700">
                {KIND_LABELS[r.kind]} · {STATUS_LABELS[r.status]}
              </p>
              {r.status === "rejected" && r.reviewNote ? (
                <p className="text-sm text-amber-900">Orientação: {r.reviewNote}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
