/**
 * Busca de feeds RSS, mapas do site e páginas externas, com tempo limite e
 * tamanho máximo. Só https; segue redirecionamentos do próprio fetch.
 */
export type FeedFetcher = (url: string) => Promise<string>;

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const USER_AGENT = "ComunidadeCentauri/1.0 (importador de conteúdo)";

export const fetchFeed: FeedFetcher = async (url) => {
  if (!url.startsWith("https://")) throw new Error("O endereço do feed precisa ser https.");
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/xml, text/xml" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`O feed respondeu ${res.status}.`);
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) throw new Error("O feed é grande demais.");
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error("O feed é grande demais.");
  return text;
};

/**
 * Lê só o cabeçalho (<head>) de uma página HTML: é onde ficam título, resumo,
 * imagem e data (metadados Open Graph). Para de baixar ao chegar em </head>.
 */
export const fetchPageHead: FeedFetcher = async (url) => {
  if (!url.startsWith("https://")) throw new Error("O endereço da página precisa ser https.");
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`A página respondeu ${res.status}.`);
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let html = "";
  try {
    while (html.length < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
      const end = html.search(/<\/head>/i);
      if (end >= 0) return html.slice(0, end);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return html.slice(0, MAX_BYTES);
};
