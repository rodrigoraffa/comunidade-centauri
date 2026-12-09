import "server-only";
import { unstable_cache } from "next/cache";
import { ISS_NORAD_ID, parseTle, type Tle } from "@/modules/iss";

/**
 * Elementos orbitais (TLE) da ISS vindos do CelesTrak, serviço público e gratuito,
 * sem chave de API. A política de uso do CelesTrak pede no máximo um download a
 * cada 2 horas por objeto: guardamos o resultado por 6 horas no cache de dados
 * da Next.js e também em memória, para seguir funcionando se o CelesTrak cair.
 */
const SOURCE_URL = `https://celestrak.org/NORAD/elements/gp.php?CATNR=${ISS_NORAD_ID}&FORMAT=tle`;
const TIMEOUT_MS = 10_000;
const REVALIDATE_SECONDS = 6 * 3600;

let lastGood: Tle | null = null;

export async function downloadIssTle(fetcher: typeof fetch = fetch): Promise<Tle> {
  const res = await fetcher(SOURCE_URL, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "User-Agent": "ComunidadeCentauri/1.0 (passagens da ISS)", Accept: "text/plain" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`O CelesTrak respondeu ${res.status}.`);
  const text = (await res.text()).slice(0, 2000);
  const tle = parseTle(text);
  if (!tle) throw new Error("Resposta do CelesTrak não é um TLE válido da ISS.");
  return tle;
}

// Erros não entram no cache: a próxima visita tenta de novo.
const cachedTle = unstable_cache(() => downloadIssTle(), ["iss-tle", String(ISS_NORAD_ID)], {
  revalidate: REVALIDATE_SECONDS,
});

/** TLE atual da ISS, ou null se não houver dado disponível agora. */
export async function getIssTle(): Promise<Tle | null> {
  try {
    lastGood = await cachedTle();
  } catch (err) {
    console.error("[iss] falha ao obter TLE", err);
  }
  return lastGood;
}
