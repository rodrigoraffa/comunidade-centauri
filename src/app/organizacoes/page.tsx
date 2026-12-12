import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { listPublicOrganizations, logoUrl, ORGANIZATION_TYPE_LABELS } from "@/modules/organizations";
import { ORGANIZATION_TYPES, type OrganizationType } from "@/modules/permissions";

export const metadata: Metadata = { title: "Organizações" };

export default async function OrganizationsPage({ searchParams }: PageProps<"/organizacoes">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const type = ORGANIZATION_TYPES.includes(sp.tipo as OrganizationType) ? (sp.tipo as OrganizationType) : undefined;
  const actor = await getCurrentActor();
  const found = await listPublicOrganizations(getDb(), { q: q || undefined, type });
  // O Superclube aparece em destaque, acima da lista (D-034).
  const superclub = found.find((o) => o.type === "superclub");
  const orgs = found.filter((o) => o.type !== "superclub");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Escolas, clubes e grupos</h1>
          <p className="text-slate-700">Encontre quem faz ciência perto de você e peça para participar.</p>
        </div>
        {actor.userId ? (
          <div className="flex flex-wrap gap-2">
            <Link href="/organizacoes/minhas" className="btn-secondary">
              Minhas organizações
            </Link>
            <Link href="/cadastrar-organizacao" className="btn-primary">
              Cadastrar minha organização
            </Link>
          </div>
        ) : (
          <Link href="/cadastrar" className="btn-primary">
            Crie sua conta para participar
          </Link>
        )}
      </div>

      <form role="search" className="card flex flex-col gap-3 sm:flex-row sm:items-end" action="/organizacoes">
        <div className="flex-1 space-y-1">
          <label htmlFor="q" className="block text-sm font-medium">
            Buscar por nome ou área
          </label>
          <input id="q" name="q" defaultValue={q} className="input" maxLength={100} />
        </div>
        <div className="space-y-1">
          <label htmlFor="tipo" className="block text-sm font-medium">
            Tipo
          </label>
          <select id="tipo" name="tipo" defaultValue={type ?? ""} className="input">
            <option value="">Todos</option>
            {ORGANIZATION_TYPES.filter((t) => t !== "superclub").map((t) => (
              <option key={t} value={t}>
                {ORGANIZATION_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn-primary">
          Buscar
        </button>
      </form>

      {superclub ? (
        <section
          aria-label="Superclube"
          className="starfield flex flex-col gap-4 rounded-2xl p-6 text-white sm:flex-row sm:items-center"
        >
          {superclub.logoPath ? (
            // eslint-disable-next-line @next/next/no-img-element -- imagem servida pela rota própria (bucket privado)
            <img
              src={logoUrl(superclub.slug, superclub.logoPath)!}
              alt=""
              width={96}
              height={96}
              className="h-24 w-24 shrink-0 rounded-xl bg-white object-contain p-1"
            />
          ) : null}
          <div className="space-y-1">
            <p className="inline-block rounded bg-star-400 px-2 py-0.5 text-xs font-bold uppercase tracking-widest text-brand-900">
              Superclube
            </p>
            <h2 className="font-display text-3xl font-bold">
              <Link href={`/o/${superclub.slug}`} className="hover:underline">
                {superclub.name}
              </Link>
            </h2>
            {superclub.area ? <p className="text-slate-200">{superclub.area}</p> : null}
          </div>
        </section>
      ) : null}

      {orgs.length === 0 && !superclub ? (
        <p className="card text-slate-700">Nenhuma organização encontrada.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {orgs.map((o) => (
            <li key={o.id} className="card flex items-start gap-3">
              {o.logoPath ? (
                // eslint-disable-next-line @next/next/no-img-element -- imagem servida pela rota própria (bucket privado)
                <img
                  src={logoUrl(o.slug, o.logoPath)!}
                  alt=""
                  width={48}
                  height={48}
                  loading="lazy"
                  className="h-12 w-12 shrink-0 rounded-md border bg-white object-contain"
                />
              ) : null}
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                  {ORGANIZATION_TYPE_LABELS[o.type]}
                </p>
                <h2 className="mt-1 text-lg font-semibold">
                  <Link href={`/o/${o.slug}`} className="hover:underline">
                    {o.name}
                  </Link>
                </h2>
                {o.area ? <p className="text-sm text-slate-700">{o.area}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
