"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { compassPoint, predictVisiblePasses, tleAgeDays, type IssPass, type Tle } from "@/modules/iss";

// Leaflet só carrega quando alguém abre um mapa (e nunca no servidor).
const PassMap = dynamic(() => import("./pass-map").then((m) => m.PassMap), {
  ssr: false,
  loading: () => <p className="text-sm text-slate-600">Carregando mapa…</p>,
});

interface CityOption {
  ibge: string;
  name: string;
  uf: string;
  lat: number;
  lon: number;
  timeZone: string;
}

interface Place {
  label: string;
  lat: number;
  lon: number;
  timeZone: string;
}

const DAYS_AHEAD = 10;
/** Coordenadas arredondadas a 0,01° (~1 km): não muda a previsão e evita guardar a posição exata. */
const round2 = (n: number) => Math.round(n * 100) / 100;
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";

function timeZoneLabel(tz: string): string {
  if (tz === "America/Sao_Paulo") return "horário de Brasília";
  return `fuso ${tz.split("/").pop()!.replace(/_/g, " ")}`;
}

function parseCoord(value: string, limit: number): number | null {
  const n = Number(value.trim().replace(",", "."));
  return value.trim() && Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

/**
 * Passagens visíveis da ISS. Tudo é calculado neste navegador: a localização
 * não é enviada ao servidor nem guardada (nem em cookies, nem no aparelho).
 */
export function IssPasses({ tle, cities }: { tle: Tle; cities: CityOption[] }) {
  const [place, setPlace] = useState<Place | null>(null);
  const [geoStatus, setGeoStatus] = useState<"idle" | "waiting" | "denied" | "unavailable">("idle");
  const [result, setResult] = useState<{ place: Place; passes: IssPass[] } | null>(null);
  const [cityIbge, setCityIbge] = useState("");
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [coordError, setCoordError] = useState("");
  const [openMap, setOpenMap] = useState<string | null>(null);

  const ageDays = useMemo(() => tleAgeDays(tle.epoch), [tle.epoch]);
  const tooOld = ageDays > 30;

  useEffect(() => {
    if (!place || tooOld) return;
    // Deixa a interface mostrar "Calculando…" antes do cálculo (algumas centenas de ms).
    const id = window.setTimeout(() => {
      setResult({
        place,
        passes: predictVisiblePasses(tle, { lat: place.lat, lon: place.lon }, new Date(), DAYS_AHEAD),
      });
    }, 30);
    return () => window.clearTimeout(id);
  }, [place, tle, tooOld]);

  const passes = result && result.place === place ? result.passes : null;

  function useMyLocation() {
    if (!("geolocation" in navigator)) {
      setGeoStatus("unavailable");
      return;
    }
    setGeoStatus("waiting");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoStatus("idle");
        setCityIbge("");
        const la = round2(pos.coords.latitude);
        const lo = round2(pos.coords.longitude);
        setPlace({ label: "sua localização atual", lat: la, lon: lo, timeZone: browserTimeZone() });
      },
      (err) => setGeoStatus(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 10 * 60_000 },
    );
  }

  function chooseCity(ibge: string) {
    setCityIbge(ibge);
    const c = cities.find((x) => x.ibge === ibge);
    if (c) setPlace({ label: `${c.name} (${c.uf})`, lat: c.lat, lon: c.lon, timeZone: c.timeZone });
  }

  function submitCoords(e: React.FormEvent) {
    e.preventDefault();
    const la = parseCoord(lat, 90);
    const lo = parseCoord(lon, 180);
    if (la === null || lo === null) {
      setCoordError("Informe latitude entre −90 e 90 e longitude entre −180 e 180 (ex.: −22,9 e −47,1).");
      return;
    }
    setCoordError("");
    setCityIbge("");
    const label = `${round2(la).toString().replace(".", ",")}°, ${round2(lo).toString().replace(".", ",")}°`;
    setPlace({ label, lat: round2(la), lon: round2(lo), timeZone: browserTimeZone() });
  }

  const fmtDay = (d: Date, tz: string) => {
    const text = d.toLocaleDateString("pt-BR", { timeZone: tz, weekday: "long", day: "numeric", month: "long" });
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  const fmtTime = (d: Date, tz: string) =>
    d.toLocaleTimeString("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const updated = new Date(tle.epoch).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="space-y-6">
      <section className="card space-y-4" aria-labelledby="local">
        <h2 id="local" className="text-lg font-semibold">
          De onde você vai observar?
        </h2>
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
          <div>
            <button type="button" className="btn-primary" onClick={useMyLocation} disabled={geoStatus === "waiting"}>
              {geoStatus === "waiting" ? "Obtendo localização…" : "Usar minha localização"}
            </button>
          </div>
          <div className="space-y-1">
            <label htmlFor="iss-cidade" className="block text-sm font-medium">
              Ou escolha uma capital
            </label>
            <select id="iss-cidade" className="input" value={cityIbge} onChange={(e) => chooseCity(e.target.value)}>
              <option value="" disabled>
                Selecione…
              </option>
              {cities.map((c) => (
                <option key={c.ibge} value={c.ibge}>
                  {c.name} ({c.uf})
                </option>
              ))}
            </select>
          </div>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer underline underline-offset-2">Informar latitude e longitude</summary>
          <form onSubmit={submitCoords} className="mt-2 flex flex-wrap items-end gap-2" noValidate>
            <div className="space-y-1">
              <label htmlFor="iss-lat" className="block">
                Latitude
              </label>
              <input
                id="iss-lat"
                inputMode="decimal"
                placeholder="ex.: -22,9"
                className="input w-36"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="iss-lon" className="block">
                Longitude
              </label>
              <input
                id="iss-lon"
                inputMode="decimal"
                placeholder="ex.: -47,1"
                className="input w-36"
                value={lon}
                onChange={(e) => setLon(e.target.value)}
              />
            </div>
            <button type="submit" className="btn-secondary">
              Calcular
            </button>
          </form>
          {coordError ? (
            <p role="alert" className="mt-2 text-red-700">
              {coordError}
            </p>
          ) : null}
        </details>
        {geoStatus === "denied" ? (
          <p role="alert" className="text-sm text-red-700">
            O navegador não liberou a localização. Escolha uma capital ou informe latitude e longitude.
          </p>
        ) : null}
        {geoStatus === "unavailable" ? (
          <p role="alert" className="text-sm text-red-700">
            Não foi possível obter a localização deste aparelho. Escolha uma capital ou informe latitude e longitude.
          </p>
        ) : null}
        <p className="text-sm text-slate-600">
          <strong>Privacidade:</strong> sua localização é usada só neste aparelho para fazer o cálculo. Ela não é
          enviada à Comunidade Centauri e não fica guardada. Se você abrir o mapa de uma passagem, o navegador baixa as
          imagens da região no OpenStreetMap (sem enviar suas coordenadas exatas).
        </p>
      </section>

      {tooOld ? (
        <p role="alert" className="card border-amber-300 bg-amber-50">
          Os dados orbitais disponíveis estão desatualizados, então não dá para prever as passagens com segurança agora.
        </p>
      ) : null}

      {place && !tooOld ? (
        <section className="space-y-3" aria-labelledby="passagens" aria-live="polite">
          <h2 id="passagens" className="text-lg font-semibold">
            Próximas passagens visíveis — {place.label}
          </h2>
          <p className="text-sm text-slate-600">
            Próximos {DAYS_AHEAD} dias, {timeZoneLabel(place.timeZone)}. Mostramos só as passagens com o céu escuro, a
            ISS iluminada pelo Sol e pelo menos 10° acima do horizonte.
          </p>
          {passes === null ? (
            <p>Calculando…</p>
          ) : passes.length === 0 ? (
            <p className="card">
              Nenhuma passagem visível nos próximos {DAYS_AHEAD} dias. Isso é normal: há semanas em que a ISS só passa
              de dia ou na sombra da Terra. Volte daqui a alguns dias.
            </p>
          ) : (
            <ol className="grid gap-3 md:grid-cols-2">
              {passes.map((p) => (
                <li key={p.start.time.toISOString()} className="card space-y-2">
                  <p className="font-semibold">{fmtDay(p.start.time, place.timeZone)}</p>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                    <dt className="text-slate-600">Aparece</dt>
                    <dd>
                      <strong>{fmtTime(p.start.time, place.timeZone)}</strong> a {p.start.elevation}° no{" "}
                      {compassPoint(p.start.azimuth)}
                    </dd>
                    <dt className="text-slate-600">Ponto mais alto</dt>
                    <dd>
                      {fmtTime(p.max.time, place.timeZone)} a <strong>{p.max.elevation}°</strong> no{" "}
                      {compassPoint(p.max.azimuth)}
                    </dd>
                    <dt className="text-slate-600">Desaparece</dt>
                    <dd>
                      {fmtTime(p.end.time, place.timeZone)} a {p.end.elevation}° no {compassPoint(p.end.azimuth)}
                      {p.entersShadow ? " (entra na sombra da Terra)" : ""}
                    </dd>
                    <dt className="text-slate-600">Duração</dt>
                    <dd>{Math.max(1, Math.round(p.durationSeconds / 60))} min</dd>
                    <dt className="text-slate-600">Brilho</dt>
                    <dd>
                      magnitude {p.magnitude.toLocaleString("pt-BR", { minimumFractionDigits: 1 })}
                      {p.magnitude <= -3 ? " (muito brilhante)" : p.magnitude <= -1.5 ? " (brilhante)" : ""}
                    </dd>
                  </dl>
                  {p.max.elevation >= 40 ? (
                    <p className="inline-block rounded bg-star-400 px-2 py-0.5 text-xs font-semibold text-space-950">
                      Ótima para observar
                    </p>
                  ) : null}
                  <div>
                    <button
                      type="button"
                      className="btn-secondary px-3 py-1.5 text-sm"
                      aria-expanded={openMap === p.start.time.toISOString()}
                      aria-controls={`mapa-${p.start.time.getTime()}`}
                      onClick={() =>
                        setOpenMap((cur) => (cur === p.start.time.toISOString() ? null : p.start.time.toISOString()))
                      }
                    >
                      {openMap === p.start.time.toISOString() ? "Fechar mapa" : "Ver mapa da trajetória"}
                    </button>
                  </div>
                  {openMap === p.start.time.toISOString() ? (
                    <figure id={`mapa-${p.start.time.getTime()}`} className="space-y-1">
                      <PassMap
                        pass={p}
                        observer={{ lat: place.lat, lon: place.lon }}
                        observerLabel={place.label === "sua localização atual" ? "Você" : place.label}
                        timeZone={place.timeZone}
                      />
                      <figcaption className="text-xs text-slate-600">
                        Trajeto da ISS visto de cima. Linha laranja: trecho em que dá para ver a ISS. Tracejado: a ISS
                        está acima do horizonte, mas baixa demais, na sombra da Terra ou com o céu ainda claro. Ponto
                        azul: o local escolhido.
                      </figcaption>
                    </figure>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : null}

      <p className="text-xs text-slate-600">
        Dados orbitais públicos do{" "}
        <a href="https://celestrak.org" rel="noopener noreferrer" target="_blank">
          CelesTrak
        </a>{" "}
        (elementos de {updated}, horário de Brasília), atualizados várias vezes por dia. Direções: N norte, L leste, S
        sul, O oeste.
      </p>
    </div>
  );
}
