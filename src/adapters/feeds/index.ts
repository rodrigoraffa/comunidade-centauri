/**
 * Busca de feeds RSS externos, com tempo limite e tamanho máximo.
 * Só https; segue redirecionamentos do próprio fetch.
 */
export type FeedFetcher = (url: string) => Promise<string>;

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

export const fetchFeed: FeedFetcher = async (url) => {
  if (!url.startsWith("https://")) throw new Error("O endereço do feed precisa ser https.");
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      "User-Agent": "ComunidadeCentauri/1.0 (importador RSS)",
      Accept: "application/rss+xml, application/xml, text/xml",
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`O feed respondeu ${res.status}.`);
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) throw new Error("O feed é grande demais.");
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error("O feed é grande demais.");
  return text;
};
