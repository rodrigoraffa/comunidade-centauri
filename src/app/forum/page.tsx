import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { listPublicForums } from "@/modules/forums";

export const metadata: Metadata = { title: "Fóruns" };

export default async function ForumsPage() {
  await requireUser("/forum");
  const forums = await listPublicForums(getDb());
  const groups = new Map<string, typeof forums>();
  for (const f of forums) {
    const key = f.categoryName ?? "Geral";
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(f);
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Fóruns</h1>
        <p className="text-slate-700">
          Perguntas, projetos e trocas entre clubes e grupos. Antes de publicar, leia a{" "}
          <Link href="/moderacao/politica" className="link">
            política de moderação
          </Link>
          .
        </p>
      </div>
      {forums.length === 0 ? (
        <p className="card text-slate-700">Os fóruns públicos ainda estão sendo preparados pela equipe Centauri.</p>
      ) : (
        [...groups.entries()].map(([category, list]) => (
          <section key={category} className="space-y-2" aria-labelledby={`cat-${category}`}>
            <h2 id={`cat-${category}`} className="text-lg font-semibold">
              {category}
            </h2>
            <ul className="divide-y rounded-xl border border-slate-200 bg-white">
              {list.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                  <div>
                    <Link href={`/forum/${f.id}`} className="font-medium hover:underline">
                      {f.name}
                    </Link>
                    {f.audience === "supporters" ? (
                      <span className="ml-2 rounded-full bg-star-400 px-2 py-0.5 text-xs font-semibold text-brand-900">
                        Membros Apoiadores
                      </span>
                    ) : null}
                    {f.description ? <p className="text-sm text-slate-700">{f.description}</p> : null}
                  </div>
                  <span className="text-sm text-slate-600">
                    {f.topicCount} {f.topicCount === 1 ? "tópico" : "tópicos"}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
