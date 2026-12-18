import {
  degreesToRadians,
  ecfToLookAngles,
  eciToEcf,
  eciToGeodetic,
  gstime,
  jday,
  propagate,
  radiansToDegrees,
  shadowFraction,
  sunPos,
  twoline2satrec,
  type EciVec3,
  type GeodeticLocation,
  type SatRec,
} from "satellite.js";
import type { Tle } from "./tle";

/**
 * Previsão de passagens visíveis da ISS para um observador.
 *
 * Roda no navegador (a localização da pessoa não sai do aparelho) e também no
 * servidor/testes. Propagação SGP4 (satellite.js, MIT) a partir do TLE público.
 *
 * Uma passagem é "visível" no trecho em que, ao mesmo tempo:
 * - a ISS está a pelo menos 10° acima do horizonte;
 * - a ISS está iluminada pelo Sol (fora da sombra da Terra);
 * - o céu do observador está escuro o bastante (Sol abaixo de −6°, fim do crepúsculo civil).
 */

export interface Observer {
  lat: number;
  lon: number;
  /** Altitude do observador em metros (opcional). */
  heightM?: number;
}

export interface PassPoint {
  time: Date;
  /** Altura acima do horizonte, em graus. */
  elevation: number;
  /** Azimute em graus (0 = norte, 90 = leste). */
  azimuth: number;
  /** Ponto da Terra logo abaixo da ISS (graus). */
  lat: number;
  lon: number;
}

/** Ponto do trajeto da ISS sobre a Terra, para o mapa. */
export interface TrackPoint {
  time: Date;
  lat: number;
  /** Longitude "desenrolada" perto da do observador (pode passar de ±180 no oceano Pacífico). */
  lon: number;
  /** true no trecho em que a passagem é visível. */
  visible: boolean;
}

export interface IssPass {
  /** Momento em que a ISS fica visível. */
  start: PassPoint;
  /** Ponto mais alto do trecho visível. */
  max: PassPoint;
  /** Momento em que a ISS deixa de ser visível (horizonte ou sombra da Terra). */
  end: PassPoint;
  durationSeconds: number;
  /** Magnitude estimada no ponto mais alto (quanto menor, mais brilhante). */
  magnitude: number;
  /** true quando a ISS some antes do horizonte por entrar na sombra da Terra. */
  entersShadow: boolean;
  /** Trajeto enquanto a ISS está acima do horizonte do observador (um ponto a cada ~10 s). */
  track: TrackPoint[];
}

export const MIN_ELEVATION = 10;
export const SUN_MAX_ALTITUDE = -6;
const MIN_VISIBLE_SECONDS = 60;
/** Magnitude padrão da ISS a 1000 km com ângulo de fase de 90°. */
const STANDARD_MAGNITUDE = -1.8;
const AU_KM = 149_597_870.7;

interface Sample {
  time: Date;
  elevation: number;
  azimuth: number;
  rangeKm: number;
  sunlit: boolean;
  dark: boolean;
  satEci: EciVec3<number>;
  lat: number;
  lon: number;
  sunEciKm: EciVec3<number>;
  observerEci: EciVec3<number>;
}

function geodetic(observer: Observer): GeodeticLocation {
  return {
    latitude: degreesToRadians(observer.lat),
    longitude: degreesToRadians(observer.lon),
    height: (observer.heightM ?? 0) / 1000,
  } as GeodeticLocation;
}

function observerEci(observer: Observer, gmst: number): EciVec3<number> {
  // Posição do observador em coordenadas fixas na Terra (WGS84), girada pelo tempo sideral.
  const a = 6378.137;
  const f = 1 / 298.257223563;
  const e2 = f * (2 - f);
  const lat = degreesToRadians(observer.lat);
  const lon = degreesToRadians(observer.lon) + gmst;
  const h = (observer.heightM ?? 0) / 1000;
  const n = a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
  return {
    x: (n + h) * Math.cos(lat) * Math.cos(lon),
    y: (n + h) * Math.cos(lat) * Math.sin(lon),
    z: (n * (1 - e2) + h) * Math.sin(lat),
  };
}

/** Altura do Sol (graus) vista pelo observador. */
export function sunAltitude(observer: Observer, time: Date): number {
  const gmst = gstime(time);
  const s = sunPos(jday(time)).rsun;
  const sunEcf = eciToEcf({ x: s.x * AU_KM, y: s.y * AU_KM, z: s.z * AU_KM }, gmst);
  return radiansToDegrees(ecfToLookAngles(geodetic(observer), sunEcf).elevation);
}

function sample(satrec: SatRec, observer: Observer, geo: GeodeticLocation, time: Date): Sample | null {
  const pv = propagate(satrec, time);
  if (!pv || typeof pv.position !== "object") return null;
  const gmst = gstime(time);
  const look = ecfToLookAngles(geo, eciToEcf(pv.position, gmst));
  const sunAu = sunPos(jday(time)).rsun;
  const sunEciKm = { x: sunAu.x * AU_KM, y: sunAu.y * AU_KM, z: sunAu.z * AU_KM };
  const sunLook = ecfToLookAngles(geo, eciToEcf(sunEciKm, gmst));
  const ground = eciToGeodetic(pv.position, gmst);
  return {
    time,
    lat: radiansToDegrees(ground.latitude),
    lon: unwrap(radiansToDegrees(ground.longitude), observer.lon),
    elevation: radiansToDegrees(look.elevation),
    azimuth: (radiansToDegrees(look.azimuth) + 360) % 360,
    rangeKm: look.rangeSat,
    sunlit: shadowFraction(sunAu, pv.position) < 0.5,
    dark: radiansToDegrees(sunLook.elevation) < SUN_MAX_ALTITUDE,
    satEci: pv.position,
    sunEciKm,
    observerEci: observerEci(observer, gmst),
  };
}

/** Longitude dentro de ±180° da referência, para o trajeto não "pular" no antimeridiano. */
function unwrap(lon: number, reference: number): number {
  let l = lon;
  while (l - reference > 180) l -= 360;
  while (l - reference < -180) l += 360;
  return l;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

const visible = (s: Sample) => s.elevation >= MIN_ELEVATION && s.sunlit && s.dark;

/** Magnitude aproximada (esfera difusa): distância e ângulo de fase Sol–ISS–observador. */
function magnitude(s: Sample): number {
  const toSun = sub(s.sunEciKm, s.satEci);
  const toObs = sub(s.observerEci, s.satEci);
  const cos = dot(toSun, toObs) / (norm(toSun) * norm(toObs));
  const phase = Math.acos(Math.max(-1, Math.min(1, cos)));
  const phaseTerm = Math.sin(phase) + (Math.PI - phase) * Math.cos(phase);
  const mag = STANDARD_MAGNITUDE + 5 * Math.log10(s.rangeKm / 1000) - 2.5 * Math.log10(Math.max(phaseTerm, 1e-3));
  return Math.round(mag * 10) / 10;
}

const sub = (a: EciVec3<number>, b: EciVec3<number>) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: EciVec3<number>, b: EciVec3<number>) => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = (a: EciVec3<number>) => Math.sqrt(dot(a, a));

const point = (s: Sample): PassPoint => ({
  time: s.time,
  elevation: Math.round(s.elevation),
  azimuth: Math.round(s.azimuth),
  lat: round3(s.lat),
  lon: round3(s.lon),
});

const TRACK_EVERY = 5; // amostras de 2 s → um ponto a cada 10 s

function track(fine: Sample[], first: Sample, last: Sample): TrackPoint[] {
  const keep = fine.filter((f, i) => i % TRACK_EVERY === 0 || i === fine.length - 1 || f === first || f === last);
  return keep.map((f) => ({
    time: f.time,
    lat: round3(f.lat),
    lon: round3(f.lon),
    visible: f.time >= first.time && f.time <= last.time,
  }));
}

/**
 * Lista as passagens visíveis da ISS a partir de `from`, nos próximos `days` dias.
 * Passagens com menos de 1 minuto visível ficam de fora.
 */
export function predictVisiblePasses(
  tle: Pick<Tle, "line1" | "line2">,
  observer: Observer,
  from: Date = new Date(),
  days = 10,
): IssPass[] {
  const satrec = twoline2satrec(tle.line1, tle.line2);
  const geo = geodetic(observer);
  const passes: IssPass[] = [];
  const end = from.getTime() + days * 86_400_000;
  const coarseStep = 30_000;
  const fineStep = 2_000;

  let t = from.getTime();
  while (t < end) {
    const s = sample(satrec, observer, geo, new Date(t));
    if (!s) return passes; // TLE inválido ou propagação falhou
    if (s.elevation < 0) {
      t += coarseStep;
      continue;
    }
    // Acima do horizonte: volta um passo e varre a passagem inteira com passo fino.
    const fine: Sample[] = [];
    let u = Math.max(from.getTime(), t - coarseStep);
    for (;;) {
      const f = sample(satrec, observer, geo, new Date(u));
      if (!f) break;
      if (f.elevation >= 0) fine.push(f);
      else if (fine.length) break;
      u += fineStep;
      if (u > end + 30 * 60_000) break;
    }
    t = u + coarseStep;

    // Maior trecho contínuo visível dentro da passagem.
    let best: Sample[] = [];
    let run: Sample[] = [];
    for (const f of fine) {
      if (visible(f)) run.push(f);
      else {
        if (run.length > best.length) best = run;
        run = [];
      }
    }
    if (run.length > best.length) best = run;
    if (best.length < 2) continue;
    const first = best[0]!;
    const last = best[best.length - 1]!;
    const durationSeconds = Math.round((last.time.getTime() - first.time.getTime()) / 1000);
    if (durationSeconds < MIN_VISIBLE_SECONDS) continue;
    if (first.time.getTime() > end) break;
    const top = best.reduce((a, b) => (b.elevation > a.elevation ? b : a));
    const brightest = Math.min(...best.map(magnitude));
    const next = fine[fine.indexOf(last) + 1];
    passes.push({
      start: point(first),
      max: point(top),
      end: point(last),
      durationSeconds,
      magnitude: brightest,
      entersShadow: Boolean(next && next.elevation >= MIN_ELEVATION && !next.sunlit),
      track: track(fine, first, last),
    });
  }
  return passes;
}
