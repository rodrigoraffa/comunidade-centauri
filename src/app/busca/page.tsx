import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { ANONYMOUS } from "@/modules/permissions";
import { GROUP_LABELS, MIN_QUERY, searchSite, type SearchGroup, type SearchResult } from "@/modules/search";

export const metadata: Metadata = { title: "Buscar no site" };

const GROUP_ORDER: SearchGroup[] = ["pages", "courses", "library", "content", "planetary", "forums", "organizations"];

/** Resultados completos da busca (D-049): destino do Enter na caixa do cabeçalho e versão sem JavaScript. */
export default async function SearchPage({ searchParams }: PageProps<"/busca">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const actor = await getCurrentActor().catch(() => ANONYMOUS);
  const { results } = q ? await searchSite(getDb(), actor, q, { perGroup: 20 }) : { results: [] as SearchResult[] };
  const groups = GROUP_ORDER.map((g) => ({ group: g, items: results.filter((r) => r.group === g) })).filter(
    (g) => g.items.length > 0,
  );

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Buscar no site</h1>
      <form role="search" action="/busca" className="card flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1">
          <label htmlFor="busca-q" className="block text-sm font-medium">
            O que você procura?
          </label>
          <input
            id="busca-q"
            name="q"
            type="search"
            defaultValue={q}
            className="input"
            maxLength={80}
            placeholder="Ex.: eclipse, foguete, Defesa Planetária, curso"
          />
        </div>
        <button type="submit" className="btn-primary">
          Buscar
        </button>
      </form>

      {!q ? null : q.length < MIN_QUERY ? (
        <p className="text-slate-700">Digite pelo menos {MIN_QUERY} letras.</p>
      ) : groups.length === 0 ? (
        <div className="card space-y-2">
          <p className="font-semibold">Nada encontrado para “{q}”.</p>
          <p className="text-slate-700">
            Tente outra palavra, confira a grafia ou procure no{" "}
            <Link href="/suporte" className="link">
              Suporte
            </Link>
            .{actor.userId ? null : " Entrar na conta mostra também fóruns e tópicos."}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <p className="text-slate-700" aria-live="polite">
            {results.length} {results.length === 1 ? "resultado" : "resultados"} para “{q}”.
          </p>
          {groups.map(({ group, items }) => (
            <section key={group} aria-labelledby={`grupo-${group}`} className="space-y-2">
              <h2 id={`grupo-${group}`} className="text-lg font-bold">
                {GROUP_LABELS[group]}
              </h2>
              <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                {items.map((r) => (
                  <li key={`${r.group}-${r.href}`}>
                    <a
                      href={r.href}
                      {...(r.external ? { rel: "noopener", target: "_blank" } : {})}
                      className="flex items-start gap-3 px-4 py-3 hover:bg-brand-50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-brand-700">
                          {r.title}
                          {r.external ? <Icon name="external" className="ml-1 inline h-3.5 w-3.5" /> : null}
                          {r.external ? <span className="sr-only"> (abre em nova aba)</span> : null}
                        </span>
                        {r.subtitle ? <span className="block text-sm text-slate-600">{r.subtitle}</span> : null}
                      </span>
                      {r.requiresLogin ? (
                        <span className="flex shrink-0 items-center gap-1 text-xs text-slate-500">
                          <Icon name="lock" className="h-3.5 w-3.5" /> Entre para acessar
                        </span>
                      ) : null}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {actor.userId ? null : (
            <p className="text-sm text-slate-600">
              <Link href={`/entrar?next=${encodeURIComponent(`/busca?q=${encodeURIComponent(q)}`)}`} className="link">
                Entre na sua conta
              </Link>{" "}
              para buscar também nos fóruns.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
