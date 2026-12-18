/**
 * Módulo ISS: passagens visíveis da Estação Espacial Internacional.
 * Sem banco e sem dados pessoais: o cálculo pode rodar no navegador.
 */
export {
  MIN_ELEVATION,
  predictVisiblePasses,
  sunAltitude,
  type IssPass,
  type Observer,
  type PassPoint,
  type TrackPoint,
} from "./passes";
export { ISS_NORAD_ID, parseTle, tleEpoch, type Tle } from "./tle";

/** Direção cardeal (16 pontos, abreviada em português) a partir do azimute. */
export function compassPoint(azimuth: number): string {
  const dirs = ["N", "NNE", "NE", "ENE", "L", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];
  return dirs[Math.round((((azimuth % 360) + 360) % 360) / 22.5) % 16]!;
}

/** Idade dos elementos orbitais, em dias. Acima de 7 dias a previsão perde precisão. */
export function tleAgeDays(epochIso: string, now: Date = new Date()): number {
  return (now.getTime() - new Date(epochIso).getTime()) / 86_400_000;
}
