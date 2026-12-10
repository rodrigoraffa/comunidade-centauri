import Link from "next/link";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { ACCESS_LABELS, canCreateMaterial, FILE_TYPE_INFO, listCategories, listPublished } from "@/modules/library";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

/** Catálogo da Biblioteca ou dos Makers, com busca e filtros (funciona sem JavaScript). */
export async function Catalog({
  kind,
  searchParams,
  title,
  intro,
}: {
  kind: "library" | "maker";
  searchParams: SearchParams;
  title: string;
  intro: string;
}) {
  const q = one(searchParams.q);
  const category = one(searchParams.categoria);
  const accessParam = one(searchParams.acesso);
  const access = accessParam in ACCESS_LABELS ? (accessParam as keyof typeof ACCESS_LABELS) : undefined;
  const level = one(searchParams.nivel);
  const db = getDb();
  const actor = await getCurrentActor();
  const [categories, items] = await Promise.all([
    listCategories(db),
    listPublished(db, { kind, q: q || undefined, category: category || undefined, access, level: level || undefined }),
  ]);
  const base = kind === "maker" ? "/makers" : "/biblioteca";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-slate-700">{intro}</p>
        </div>
        {canCreateMaterial(actor) ? (
          <div className="flex flex-wrap gap-2">
            <Link href="/biblioteca/meus" className="btn-secondary">
              Meus envios
            </Link>
            <Link href={`/biblioteca/novo?tipo=${kind}`} className="btn-primary">
              {kind === "maker" ? "Compartilhar projeto" : "Enviar material"}
            </Link>
          </div>
        ) : null}
      </div>

      {kind === "library" ? (
        <p className="card text-slate-700">
          Procurando ferramentas, simuladores, cursos e livros abertos?{" "}
          <Link href="/biblioteca/recursos" className="font-semibold text-brand-700 hover:underline">
            Veja os recursos digitais
          </Link>{" "}
          ou os{" "}
          <Link href="/biblioteca/recursos?secao=club" className="font-semibold text-brand-700 hover:underline">
            conteúdos do Clube
          </Link>
          .
        </p>
      ) : null}

      <form role="search" action={base} className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
        <div className="space-y-1 lg:col-span-2">
          <label htmlFor="q" className="block text-sm font-medium">
            Buscar
          </label>
          <input id="q" name="q" defaultValue={q} maxLength={100} className="input" />
        </div>
        <div className="space-y-1">
          <label htmlFor="categoria" className="block text-sm font-medium">
            Área
          </label>
          <select id="categoria" name="categoria" defaultValue={category} className="input">
            <option value="">Todas</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="acesso" className="block text-sm font-medium">
            Acesso
          </label>
          <select id="acesso" name="acesso" defaultValue={access ?? ""} className="input">
            <option value="">Todos</option>
            {Object.entries(ACCESS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="nivel" className="block text-sm font-medium">
            Nível escolar
          </label>
          <input
            id="nivel"
            name="nivel"
            defaultValue={level}
            maxLength={80}
            className="input"
            placeholder="Ex.: ensino médio"
          />
        </div>
        <button type="submit" className="btn-primary sm:col-span-2 lg:col-span-5 lg:justify-self-start">
          Filtrar
        </button>
      </form>

      {items.length === 0 ? (
        <p className="card text-slate-700">Nenhum material encontrado.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((m) => (
            <li key={m.id} className="card flex flex-col gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                {m.category ?? "Sem área"}
                {m.featured ? " · Destaque" : ""}
              </p>
              <h2 className="text-lg font-semibold">
                <Link href={`/biblioteca/${m.slug}`} className="hover:underline">
                  {m.title}
                </Link>
              </h2>
              <p className="line-clamp-3 text-sm text-slate-700">{m.summary}</p>
              <p className="mt-auto text-xs text-slate-600">
                {ACCESS_LABELS[m.access]}
                {m.educationLevel ? ` · ${m.educationLevel}` : ""}
                {m.fileTypes.length > 0
                  ? ` · ${m.fileTypes.map((t) => FILE_TYPE_INFO[t as keyof typeof FILE_TYPE_INFO]?.label ?? t).join(", ")}`
                  : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
