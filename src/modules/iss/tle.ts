/**
 * Elementos orbitais em duas linhas (TLE) da ISS. Validamos formato, número do
 * satélite e dígito verificador antes de usar dados vindos de fora.
 */
export const ISS_NORAD_ID = 25544;

export interface Tle {
  name: string;
  line1: string;
  line2: string;
  /** Instante a que os elementos se referem (época do TLE). */
  epoch: string;
}

function checksumOk(line: string): boolean {
  let sum = 0;
  for (const ch of line.slice(0, 68)) {
    if (ch >= "0" && ch <= "9") sum += Number(ch);
    else if (ch === "-") sum += 1;
  }
  return sum % 10 === Number(line[68]);
}

/** Época do TLE (campo "AAddd.dddddddd" da linha 1) como data ISO. */
export function tleEpoch(line1: string): Date {
  const yy = Number(line1.slice(18, 20));
  const dayOfYear = Number(line1.slice(20, 32));
  const year = yy < 57 ? 2000 + yy : 1900 + yy;
  return new Date(Date.UTC(year, 0, 1) + (dayOfYear - 1) * 86_400_000);
}

/** Lê o texto do CelesTrak (formato TLE de 2 ou 3 linhas). Devolve null se não for um TLE válido da ISS. */
export function parseTle(text: string, noradId = ISS_NORAD_ID): Tle | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter(Boolean);
  const i = lines.findIndex((l) => l.startsWith("1 "));
  if (i < 0) return null;
  const line1 = lines[i]!;
  const line2 = lines[i + 1] ?? "";
  if (line1.length !== 69 || line2.length !== 69 || !line2.startsWith("2 ")) return null;
  if (!checksumOk(line1) || !checksumOk(line2)) return null;
  if (Number(line1.slice(2, 7)) !== noradId || Number(line2.slice(2, 7)) !== noradId) return null;
  const epoch = tleEpoch(line1);
  if (Number.isNaN(epoch.getTime())) return null;
  const name = i > 0 ? lines[i - 1]!.trim().slice(0, 40) : "ISS";
  return { name, line1, line2, epoch: epoch.toISOString() };
}
