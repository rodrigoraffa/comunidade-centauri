/**
 * Cidades de referência do calendário: as 27 capitais (código IBGE, coordenadas
 * aproximadas e fuso). A lista completa de municípios entra depois (pendência
 * registrada); até lá a pessoa também pode informar latitude e longitude.
 */
export interface City {
  ibge: string;
  name: string;
  uf: string;
  lat: number;
  lon: number;
  timeZone: string;
}

export const CAPITALS: readonly City[] = [
  { ibge: "1200401", name: "Rio Branco", uf: "AC", lat: -9.97, lon: -67.81, timeZone: "America/Rio_Branco" },
  { ibge: "2704302", name: "Maceió", uf: "AL", lat: -9.67, lon: -35.74, timeZone: "America/Maceio" },
  { ibge: "1600303", name: "Macapá", uf: "AP", lat: 0.03, lon: -51.07, timeZone: "America/Belem" },
  { ibge: "1302603", name: "Manaus", uf: "AM", lat: -3.12, lon: -60.02, timeZone: "America/Manaus" },
  { ibge: "2927408", name: "Salvador", uf: "BA", lat: -12.97, lon: -38.5, timeZone: "America/Bahia" },
  { ibge: "2304400", name: "Fortaleza", uf: "CE", lat: -3.73, lon: -38.53, timeZone: "America/Fortaleza" },
  { ibge: "5300108", name: "Brasília", uf: "DF", lat: -15.79, lon: -47.88, timeZone: "America/Sao_Paulo" },
  { ibge: "3205309", name: "Vitória", uf: "ES", lat: -20.32, lon: -40.34, timeZone: "America/Sao_Paulo" },
  { ibge: "5208707", name: "Goiânia", uf: "GO", lat: -16.68, lon: -49.25, timeZone: "America/Sao_Paulo" },
  { ibge: "2111300", name: "São Luís", uf: "MA", lat: -2.53, lon: -44.3, timeZone: "America/Fortaleza" },
  { ibge: "5103403", name: "Cuiabá", uf: "MT", lat: -15.6, lon: -56.1, timeZone: "America/Cuiaba" },
  { ibge: "5002704", name: "Campo Grande", uf: "MS", lat: -20.47, lon: -54.62, timeZone: "America/Campo_Grande" },
  { ibge: "3106200", name: "Belo Horizonte", uf: "MG", lat: -19.92, lon: -43.94, timeZone: "America/Sao_Paulo" },
  { ibge: "1501402", name: "Belém", uf: "PA", lat: -1.46, lon: -48.49, timeZone: "America/Belem" },
  { ibge: "2507507", name: "João Pessoa", uf: "PB", lat: -7.12, lon: -34.86, timeZone: "America/Fortaleza" },
  { ibge: "4106902", name: "Curitiba", uf: "PR", lat: -25.43, lon: -49.27, timeZone: "America/Sao_Paulo" },
  { ibge: "2611606", name: "Recife", uf: "PE", lat: -8.05, lon: -34.88, timeZone: "America/Recife" },
  { ibge: "2211001", name: "Teresina", uf: "PI", lat: -5.09, lon: -42.8, timeZone: "America/Fortaleza" },
  { ibge: "3304557", name: "Rio de Janeiro", uf: "RJ", lat: -22.91, lon: -43.17, timeZone: "America/Sao_Paulo" },
  { ibge: "2408102", name: "Natal", uf: "RN", lat: -5.79, lon: -35.21, timeZone: "America/Fortaleza" },
  { ibge: "4314902", name: "Porto Alegre", uf: "RS", lat: -30.03, lon: -51.23, timeZone: "America/Sao_Paulo" },
  { ibge: "1100205", name: "Porto Velho", uf: "RO", lat: -8.76, lon: -63.9, timeZone: "America/Porto_Velho" },
  { ibge: "1400100", name: "Boa Vista", uf: "RR", lat: 2.82, lon: -60.67, timeZone: "America/Boa_Vista" },
  { ibge: "4205407", name: "Florianópolis", uf: "SC", lat: -27.6, lon: -48.55, timeZone: "America/Sao_Paulo" },
  { ibge: "3550308", name: "São Paulo", uf: "SP", lat: -23.55, lon: -46.63, timeZone: "America/Sao_Paulo" },
  { ibge: "2800308", name: "Aracaju", uf: "SE", lat: -10.91, lon: -37.07, timeZone: "America/Maceio" },
  { ibge: "1721000", name: "Palmas", uf: "TO", lat: -10.18, lon: -48.33, timeZone: "America/Araguaina" },
];

export const DEFAULT_CITY = CAPITALS.find((c) => c.ibge === "3550308")!;

export function cityByIbge(code: string | null | undefined): City | null {
  return CAPITALS.find((c) => c.ibge === code) ?? null;
}

/** Local informado à mão (latitude/longitude), com fuso de Brasília por padrão. */
export function customLocation(lat: number, lon: number): City | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return {
    ibge: "",
    name: `${lat.toFixed(2).replace(".", ",")}°, ${lon.toFixed(2).replace(".", ",")}°`,
    uf: "",
    lat,
    lon,
    timeZone: "America/Sao_Paulo",
  };
}
