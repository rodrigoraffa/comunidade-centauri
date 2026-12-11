import type { Metadata } from "next";
import Link from "next/link";
import { tryGetDb } from "@/lib/db";
import { getOwnProfile } from "@/modules/accounts";
import { getCurrentActor } from "@/modules/accounts/session";
import { ANONYMOUS, can } from "@/modules/permissions";
import {
  CAPITALS,
  compass,
  entriesForAudience,
  getMonth,
  localParts,
  monthInPreview,
  resolveCity,
  skyToday,
} from "@/modules/calendar";

export const metadata: Metadata = { title: "Calendário astronômico" };

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

const KIND_ICON: Record<string, string> = {
  moon_phase: "🌙",
  season: "🌍",
  lunar_eclipse: "🌑",
  solar_eclipse: "☀️",
  opposition: "🪐",
  elongation: "✨",
  conjunction: "🔭",
  perigee: "🌕",
  meteor_shower: "☄️",
  curated: "📅",
};

export default async function CalendarPage({ searchParams }: PageProps<"/calendario">) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  // Sem banco configurado, o calendário mostra só os eventos calculados.
  const actor = await getCurrentActor().catch(() => ANONYMOUS);
  const db = tryGetDb();
  const profile = actor.userId && db ? await getOwnProfile(db, actor).catch(() => null) : null;
  const city = resolveCity({ cidade: one("cidade"), lat: one("lat"), lon: one("lon") }, profile?.municipalityIbge);
  const now = new Date();
  const today = localParts(now, city.timeZone);
  const year = Math.min(Math.max(parseInt(one("ano") ?? "", 10) || today.year, 1900), 2100);
  const month = Math.min(Math.max(parseInt(one("mes") ?? "", 10) || today.month, 1), 12);
  // Prévia aberta (mês atual e seguinte); os demais meses são da área do Membro Apoiador (D-040).
  const fullCalendar = can(actor, "supporter.area.view");
  const locked = !fullCalendar && !monthInPreview(today, year, month);
  const entries = locked ? [] : entriesForAudience(await getMonth(db, year, month, city), fullCalendar);
  const sky = skyToday(city, now);

  const time = (d: Date | null) =>
    d ? d.toLocaleTimeString("pt-BR", { timeZone: city.timeZone, hour: "2-digit", minute: "2-digit" }) : "—";
  const dayOf = (d: Date) => localParts(d, city.timeZone).day;

  const locationQuery = city.ibge ? `cidade=${city.ibge}` : `lat=${city.lat}&lon=${city.lon}`;
  const prev = month === 1 ? { ano: year - 1, mes: 12 } : { ano: year, mes: month - 1 };
  const next = month === 12 ? { ano: year + 1, mes: 1 } : { ano: year, mes: month + 1 };

  // Grade do mês (semanas começando no domingo).
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (number | null)[] = [
    ...Array<null>(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);
  const byDay = new Map<number, typeof entries>();
  for (const e of entries) {
    const d = dayOf(e.time);
    (byDay.get(d) ?? byDay.set(d, []).get(d)!).push(e);
  }
  const isCurrentMonth = year === today.year && month === today.month;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Calendário astronômico</h1>
        <p className="text-slate-700">
          Horários de {city.name}
          {city.uf ? ` (${city.uf})` : ""}. Calculados com o Astronomy Engine; chuvas de meteoros com datas aproximadas.
        </p>
        <p className="text-slate-700">
          Quer ver a Estação Espacial? Consulte as <Link href="/iss">próximas passagens visíveis da ISS</Link>.
        </p>
      </div>

      <form action="/calendario" className="card flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <input type="hidden" name="ano" value={year} />
        <input type="hidden" name="mes" value={month} />
        <div className="space-y-1">
          <label htmlFor="cidade" className="block text-sm font-medium">
            Cidade de referência
          </label>
          <select id="cidade" name="cidade" defaultValue={city.ibge} className="input">
            {!city.ibge ? <option value="">Local informado</option> : null}
            {CAPITALS.map((c) => (
              <option key={c.ibge} value={c.ibge}>
                {c.name} ({c.uf})
              </option>
            ))}
          </select>
        </div>
        <details className="text-sm sm:self-center">
          <summary className="cursor-pointer underline underline-offset-2">Usar latitude e longitude</summary>
          <div className="mt-2 flex flex-wrap gap-2">
            <label className="sr-only" htmlFor="lat">
              Latitude
            </label>
            <input id="lat" name="lat" inputMode="decimal" placeholder="Latitude (ex.: -22,9)" className="input w-40" />
            <label className="sr-only" htmlFor="lon">
              Longitude
            </label>
            <input
              id="lon"
              name="lon"
              inputMode="decimal"
              placeholder="Longitude (ex.: -47,1)"
              className="input w-40"
            />
          </div>
        </details>
        <button type="submit" className="btn-primary">
          Atualizar
        </button>
      </form>

      {isCurrentMonth ? (
        <section className="card grid gap-3 sm:grid-cols-3" aria-labelledby="hoje">
          <h2 id="hoje" className="text-lg font-semibold sm:col-span-3">
            Céu de hoje
          </h2>
          <p>
            <strong>Sol:</strong> nasce {time(sky.sun.rise)}, põe-se {time(sky.sun.set)}
          </p>
          <p>
            <strong>Lua:</strong> {sky.moonIlluminated}% iluminada ({sky.moonWaxing ? "crescendo" : "minguando"}); nasce{" "}
            {time(sky.moon.rise)}, põe-se {time(sky.moon.set)}
          </p>
          <p>
            <strong>Planetas às 21 h:</strong>{" "}
            {sky.planetsAt21h.length === 0
              ? "nenhum planeta brilhante bem acima do horizonte."
              : sky.planetsAt21h
                  .map((p) => `${p.name} (${compass(p.azimuth)}, ${Math.round(p.altitude)}° de altura)`)
                  .join("; ")}
          </p>
        </section>
      ) : null}

      <nav aria-label="Meses" className="flex items-center justify-between gap-2">
        <Link
          href={`/calendario?ano=${prev.ano}&mes=${prev.mes}&${locationQuery}`}
          className="btn-secondary px-3 py-1.5"
        >
          ← {MONTHS[prev.mes - 1]}
        </Link>
        <h2 className="text-xl font-semibold capitalize">
          {MONTHS[month - 1]} de {year}
        </h2>
        <Link
          href={`/calendario?ano=${next.ano}&mes=${next.mes}&${locationQuery}`}
          className="btn-secondary px-3 py-1.5"
        >
          {MONTHS[next.mes - 1]} →
        </Link>
      </nav>

      {locked ? (
        <section aria-labelledby="bloqueado" className="card space-y-3 text-center">
          <h2 id="bloqueado" className="text-lg font-semibold">
            Calendário completo para Membros Apoiadores
          </h2>
          <p className="text-slate-700">
            O mês atual e o próximo ficam abertos a todos. Os outros meses (passados e futuros) fazem parte da área do
            Membro Apoiador.
          </p>
          <p className="flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/apoiador" className="btn-primary">
              Como me tornar Membro Apoiador
            </Link>
            <Link href={`/calendario?${locationQuery}`} className="btn-secondary">
              Voltar ao mês atual
            </Link>
          </p>
        </section>
      ) : (
        <>
          <table
            className="hidden w-full table-fixed border-collapse text-sm md:table"
            aria-label={`Visão mensal de ${MONTHS[month - 1]}`}
          >
            <thead>
              <tr>
                {WEEKDAYS.map((w) => (
                  <th key={w} scope="col" className="py-1 text-slate-600">
                    {w}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: cells.length / 7 }, (_, w) => (
                <tr key={w}>
                  {cells.slice(w * 7, w * 7 + 7).map((d, i) => (
                    <td key={i} className="h-24 border border-slate-200 p-1 align-top">
                      {d ? (
                        <>
                          <span
                            className={
                              isCurrentMonth && d === today.day
                                ? "inline-block rounded-full bg-brand-700 px-1.5 font-semibold text-white"
                                : "font-semibold"
                            }
                          >
                            {d}
                          </span>
                          <ul className="mt-1 space-y-0.5">
                            {(byDay.get(d) ?? []).map((e) => (
                              <li key={e.id} className="truncate text-xs" title={e.title}>
                                <span aria-hidden="true">{KIND_ICON[e.kind]} </span>
                                {e.title}
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          <section aria-labelledby="lista" className="space-y-2">
            <h2 id="lista" className="text-lg font-semibold">
              Lista de eventos
            </h2>
            {entries.length === 0 ? (
              <p className="card text-slate-700">Nenhum evento neste mês.</p>
            ) : (
              <ol className="divide-y rounded-xl border border-slate-200 bg-white">
                {entries.map((e) => (
                  <li key={e.id} className="flex gap-3 p-4">
                    <span aria-hidden="true" className="text-xl">
                      {KIND_ICON[e.kind]}
                    </span>
                    <div className="space-y-1">
                      <p className="font-medium">
                        {e.title}
                        {e.visibleHere === false ? (
                          <span className="text-sm font-normal text-slate-600"> · não visível daqui</span>
                        ) : null}
                      </p>
                      <p className="text-sm text-slate-600">
                        {e.time.toLocaleString("pt-BR", {
                          timeZone: city.timeZone,
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          hour: e.kind === "meteor_shower" ? undefined : "2-digit",
                          minute: e.kind === "meteor_shower" ? undefined : "2-digit",
                        })}
                        {e.scope === "global" ? " · mesmo instante em todo o planeta" : ""}
                      </p>
                      {e.description ? <p className="text-sm text-slate-700">{e.description}</p> : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
      <p className="text-xs text-slate-600">
        Passagens de satélites e previsão do tempo para observação ainda não estão disponíveis.
      </p>
    </div>
  );
}
