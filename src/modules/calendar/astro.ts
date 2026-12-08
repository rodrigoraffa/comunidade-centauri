import * as A from "astronomy-engine";
import type { City } from "./cities";

/**
 * Eventos astronômicos calculados localmente com o Astronomy Engine (MIT,
 * precisão de cerca de 1 minuto de arco). Nada depende de serviço externo.
 */

export type AstroKind =
  | "moon_phase"
  | "season"
  | "lunar_eclipse"
  | "solar_eclipse"
  | "opposition"
  | "elongation"
  | "conjunction"
  | "perigee"
  | "meteor_shower";

export interface AstroEvent {
  id: string;
  kind: AstroKind;
  title: string;
  description: string;
  time: Date;
  /** "global": acontece para todos (mesmo instante); "local": depende do lugar. */
  scope: "global" | "local";
  /** Para eventos que dependem do céu local: dá para ver da cidade escolhida? */
  visibleHere?: boolean;
}

const PLANET_NAMES: Partial<Record<A.Body, string>> = {
  [A.Body.Mercury]: "Mercúrio",
  [A.Body.Venus]: "Vênus",
  [A.Body.Mars]: "Marte",
  [A.Body.Jupiter]: "Júpiter",
  [A.Body.Saturn]: "Saturno",
  [A.Body.Uranus]: "Urano",
  [A.Body.Neptune]: "Netuno",
};

// ---------------------------------------------------------------------------
// Fuso horário
// ---------------------------------------------------------------------------

/** Diferença do fuso em minutos (ex.: -180 para UTC-3) no instante dado. */
export function tzOffsetMinutes(timeZone: string, at: Date): number {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(part ?? "");
  if (!m) return 0;
  const sign = m[1] === "-" ? -1 : 1;
  return sign * (parseInt(m[2]!, 10) * 60 + parseInt(m[3] ?? "0", 10));
}

/** Instante (UTC) da meia-noite local do dia indicado. */
export function localMidnight(year: number, month: number, day: number, timeZone: string): Date {
  const guess = Date.UTC(year, month - 1, day);
  return new Date(guess - tzOffsetMinutes(timeZone, new Date(guess)) * 60_000);
}

/** Ano, mês e dia locais de um instante. */
export function localParts(at: Date, timeZone: string) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(at)
    .split("-")
    .map((n) => parseInt(n, 10));
  return { year: y!, month: m!, day: d! };
}

// ---------------------------------------------------------------------------
// Chuvas de meteoros (lista anual de referência da IMO; picos aproximados)
// ---------------------------------------------------------------------------

export const METEOR_SHOWERS = [
  { name: "Quadrântidas", month: 1, day: 4, zhr: 80, note: "Radiante no hemisfério norte: pouco visível no Brasil." },
  { name: "Líridas", month: 4, day: 22, zhr: 18, note: "Melhor de madrugada, baixa no céu no Sul do país." },
  { name: "Eta Aquáridas", month: 5, day: 6, zhr: 50, note: "Uma das melhores do ano no hemisfério sul; madrugada." },
  { name: "Delta Aquáridas do Sul", month: 7, day: 30, zhr: 25, note: "Boa no hemisfério sul; depois da meia-noite." },
  { name: "Perseidas", month: 8, day: 12, zhr: 100, note: "Radiante baixo no Brasil; melhor no Norte e Nordeste." },
  { name: "Oriônidas", month: 10, day: 21, zhr: 20, note: "Visível em todo o Brasil; depois da meia-noite." },
  { name: "Leônidas", month: 11, day: 17, zhr: 15, note: "Madrugada; radiante na constelação de Leão." },
  {
    name: "Geminídeas",
    month: 12,
    day: 14,
    zhr: 150,
    note: "A mais intensa do ano; visível no Brasil a partir das 22 h.",
  },
] as const;

// ---------------------------------------------------------------------------
// Cálculo do mês
// ---------------------------------------------------------------------------

const QUARTERS = ["Lua nova", "Quarto crescente", "Lua cheia", "Quarto minguante"] as const;

function moonAltitude(time: Date, city: City) {
  const obs = new A.Observer(city.lat, city.lon, 0);
  const eq = A.Equator(A.Body.Moon, time, obs, true, true);
  return A.Horizon(time, obs, eq.ra, eq.dec, "normal").altitude;
}

/** Todos os eventos astronômicos do mês (no fuso da cidade), ordenados. */
export function monthEvents(year: number, month: number, city: City): AstroEvent[] {
  const start = localMidnight(year, month, 1, city.timeZone);
  const end =
    month === 12 ? localMidnight(year + 1, 1, 1, city.timeZone) : localMidnight(year, month + 1, 1, city.timeZone);
  const inMonth = (d: Date) => d >= start && d < end;
  const events: AstroEvent[] = [];
  const observer = new A.Observer(city.lat, city.lon, 0);

  // Fases da Lua.
  let q = A.SearchMoonQuarter(start);
  while (q.time.date < end) {
    events.push({
      id: `moon-${q.time.date.toISOString()}`,
      kind: "moon_phase",
      title: QUARTERS[q.quarter]!,
      description: "Fase da Lua (mesmo instante em todo o planeta).",
      time: q.time.date,
      scope: "global",
    });
    q = A.NextMoonQuarter(q);
  }

  // Estações (nomes do hemisfério sul).
  const s = A.Seasons(year);
  const seasons: [A.AstroTime, string, string][] = [
    [s.mar_equinox, "Equinócio de março", "Início do outono no hemisfério sul."],
    [s.jun_solstice, "Solstício de junho", "Início do inverno no hemisfério sul; noite mais longa do ano."],
    [s.sep_equinox, "Equinócio de setembro", "Início da primavera no hemisfério sul."],
    [s.dec_solstice, "Solstício de dezembro", "Início do verão no hemisfério sul; dia mais longo do ano."],
  ];
  for (const [t, title, description] of seasons) {
    if (inMonth(t.date))
      events.push({
        id: `season-${t.date.toISOString()}`,
        kind: "season",
        title,
        description,
        time: t.date,
        scope: "global",
      });
  }

  // Eclipses lunares (visível se a Lua estiver acima do horizonte no máximo).
  let le = A.SearchLunarEclipse(start);
  while (le.peak.date < end) {
    const kindName =
      ({ penumbral: "penumbral", partial: "parcial", total: "total" } as Record<string, string>)[le.kind] ?? le.kind;
    const visible = moonAltitude(le.peak.date, city) > 0;
    events.push({
      id: `lunar-eclipse-${le.peak.date.toISOString()}`,
      kind: "lunar_eclipse",
      title: `Eclipse lunar ${kindName}`,
      description: visible
        ? "A Lua estará acima do horizonte no máximo do eclipse."
        : "No máximo do eclipse a Lua estará abaixo do horizonte daqui.",
      time: le.peak.date,
      scope: "local",
      visibleHere: visible,
    });
    le = A.NextLunarEclipse(le.peak);
  }

  // Eclipses solares visíveis da cidade.
  let se = A.SearchLocalSolarEclipse(start, observer);
  while (se.peak.time.date < end) {
    const kindName =
      ({ partial: "parcial", annular: "anular", total: "total" } as Record<string, string>)[se.kind] ?? se.kind;
    events.push({
      id: `solar-eclipse-${se.peak.time.date.toISOString()}`,
      kind: "solar_eclipse",
      title: `Eclipse solar ${kindName} visível daqui`,
      description: "Nunca olhe para o Sol sem filtro certificado (ISO 12312-2).",
      time: se.peak.time.date,
      scope: "local",
      visibleHere: se.peak.altitude > 0,
    });
    se = A.NextLocalSolarEclipse(se.peak.time, observer);
  }

  // Oposições (melhor época para observar planetas exteriores).
  for (const body of [A.Body.Mars, A.Body.Jupiter, A.Body.Saturn, A.Body.Uranus, A.Body.Neptune]) {
    const t = A.SearchRelativeLongitude(body, 180, start);
    if (inMonth(t.date)) {
      events.push({
        id: `opposition-${body}-${t.date.toISOString()}`,
        kind: "opposition",
        title: `${PLANET_NAMES[body]} em oposição`,
        description: "O planeta fica visível a noite toda e no seu maior brilho do ano.",
        time: t.date,
        scope: "global",
      });
    }
  }

  // Máximas elongações de Mercúrio e Vênus.
  for (const body of [A.Body.Mercury, A.Body.Venus]) {
    const e = A.SearchMaxElongation(body, start);
    if (inMonth(e.time.date)) {
      events.push({
        id: `elongation-${body}-${e.time.date.toISOString()}`,
        kind: "elongation",
        title: `${PLANET_NAMES[body]} na máxima elongação ${e.visibility === "morning" ? "a oeste (manhã)" : "a leste (fim de tarde)"}`,
        description: `Afastamento de ${e.elongation.toFixed(0)}° do Sol: boa época para ver ${PLANET_NAMES[body]} ${e.visibility === "morning" ? "antes do nascer do Sol" : "depois do pôr do Sol"}.`,
        time: e.time.date,
        scope: "global",
      });
    }
  }

  // Aproximações da Lua com planetas brilhantes (menos de 5°).
  for (const body of [A.Body.Mercury, A.Body.Venus, A.Body.Mars, A.Body.Jupiter, A.Body.Saturn]) {
    const step = 2 * 3_600_000;
    const sep = (t: number) => A.AngleBetween(A.GeoMoon(new Date(t)), A.GeoVector(body, new Date(t), true));
    let prev = sep(start.getTime() - step);
    let cur = sep(start.getTime());
    for (let t = start.getTime(); t < end.getTime(); t += step) {
      const next = sep(t + step);
      if (cur < prev && cur <= next && cur < 5) {
        const sunSep = A.AngleFromSun(body, new Date(t));
        if (sunSep > 15) {
          events.push({
            id: `conj-${body}-${t}`,
            kind: "conjunction",
            title: `Lua próxima de ${PLANET_NAMES[body]}`,
            description: `Separação de cerca de ${cur.toFixed(1).replace(".", ",")}°. Bom alvo a olho nu.`,
            time: new Date(t),
            scope: "global",
          });
        }
      }
      prev = cur;
      cur = next;
    }
  }

  // Perigeu lunar (Lua mais próxima da Terra).
  let ap = A.SearchLunarApsis(start);
  while (ap.time.date < end) {
    if (ap.kind === A.ApsisKind.Pericenter) {
      events.push({
        id: `perigee-${ap.time.date.toISOString()}`,
        kind: "perigee",
        title: "Lua no perigeu",
        description: `Lua a ${Math.round(ap.dist_km).toLocaleString("pt-BR")} km da Terra, o ponto mais próximo deste ciclo.`,
        time: ap.time.date,
        scope: "global",
      });
    }
    ap = A.NextLunarApsis(ap);
  }

  // Chuvas de meteoros (pico aproximado à 0 h local).
  for (const m of METEOR_SHOWERS) {
    if (m.month !== month) continue;
    events.push({
      id: `meteor-${m.name}-${year}`,
      kind: "meteor_shower",
      title: `Pico da chuva de meteoros ${m.name}`,
      description: `Até cerca de ${m.zhr} meteoros por hora em céu ideal (data aproximada). ${m.note}`,
      time: localMidnight(year, month, m.day, city.timeZone),
      scope: "local",
    });
  }

  // Perigeu perto da Lua cheia: a "superlua" (Lua cheia um pouco maior e mais brilhante).
  for (const p of events.filter((e) => e.kind === "perigee")) {
    const full = events.find(
      (e) => e.title === "Lua cheia" && Math.abs(e.time.getTime() - p.time.getTime()) < 36 * 3_600_000,
    );
    if (full) {
      p.title = "Lua no perigeu (superlua)";
      p.description += " Como coincide com a Lua cheia, ela parecerá um pouco maior e mais brilhante.";
    }
  }

  return events.filter((e) => inMonth(e.time)).sort((a, b) => a.time.getTime() - b.time.getTime());
}

// ---------------------------------------------------------------------------
// Céu de hoje na cidade
// ---------------------------------------------------------------------------

function riseSet(body: A.Body, observer: A.Observer, from: Date) {
  const rise = A.SearchRiseSet(body, observer, +1, from, 1);
  const set = A.SearchRiseSet(body, observer, -1, from, 1);
  return { rise: rise?.date ?? null, set: set?.date ?? null };
}

/** Nascer e ocaso do Sol e da Lua, fase da Lua e planetas visíveis às 21 h. */
export function skyToday(city: City, now: Date = new Date()) {
  const { year, month, day } = localParts(now, city.timeZone);
  const midnight = localMidnight(year, month, day, city.timeZone);
  const observer = new A.Observer(city.lat, city.lon, 0);
  const evening = new Date(midnight.getTime() + 21 * 3_600_000);
  const planets = [A.Body.Mercury, A.Body.Venus, A.Body.Mars, A.Body.Jupiter, A.Body.Saturn]
    .map((body) => {
      const eq = A.Equator(body, evening, observer, true, true);
      const hor = A.Horizon(evening, observer, eq.ra, eq.dec, "normal");
      return { name: PLANET_NAMES[body]!, altitude: hor.altitude, azimuth: hor.azimuth };
    })
    .filter((p) => p.altitude > 10);
  const illum = A.Illumination(A.Body.Moon, now);
  return {
    sun: riseSet(A.Body.Sun, observer, midnight),
    moon: riseSet(A.Body.Moon, observer, midnight),
    moonIlluminated: Math.round(illum.phase_fraction * 100),
    moonWaxing: A.MoonPhase(now) < 180,
    planetsAt21h: planets,
  };
}

/** Direção cardeal aproximada a partir do azimute. */
export function compass(azimuth: number): string {
  const dirs = ["norte", "nordeste", "leste", "sudeste", "sul", "sudoeste", "oeste", "noroeste"];
  return dirs[Math.round(azimuth / 45) % 8]!;
}
