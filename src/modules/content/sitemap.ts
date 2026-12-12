import { XMLParser } from "fast-xml-parser";
import { htmlToText, httpsUrl, truncate, type FeedItem } from "./rss";

/**
 * Arquivo completo do blog. O feed RSS do Wix só traz os 20 artigos mais
 * recentes; o mapa do site (blog-posts-sitemap.xml) lista todos. De cada
 * artigo lemos só os metadados públicos do cabeçalho da página (Open Graph):
 * título, resumo, imagem e data. O texto completo continua no site do Clube.
 */

export interface SitemapEntry {
  url: string;
  lastmod: Date | null;
  imageUrl: string | null;
}

const parser = new XMLParser({
  ignoreAttributes: true,
  processEntities: true,
  htmlEntities: false,
  isArray: (name) => name === "url" || name === "image:image",
});

export function parseSitemap(xml: string): SitemapEntry[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("Mapa do site inválido: DTD não é aceito.");
  const doc = parser.parse(xml) as { urlset?: { url?: Record<string, unknown>[] } };
  if (!doc.urlset) throw new Error("Mapa do site inválido: lista de endereços não encontrada.");
  const out: SitemapEntry[] = [];
  const seen = new Set<string>();
  for (const u of doc.urlset.url ?? []) {
    const url = httpsUrl(u.loc);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const lastmod = u.lastmod ? new Date(String(u.lastmod)) : null;
    const images = (u["image:image"] as Record<string, unknown>[] | undefined) ?? [];
    out.push({
      url,
      lastmod: lastmod && !Number.isNaN(lastmod.getTime()) ? lastmod : null,
      imageUrl: httpsUrl(images[0]?.["image:loc"]),
    });
  }
  return out;
}

/** Lê <meta property|name="..." content="..."> do HTML, em qualquer ordem de atributos. */
export function readMetaTags(html: string): Map<string, string> {
  const metas = new Map<string, string>();
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = new Map<string, string>();
    for (const m of tag.matchAll(/([a-z:_-]+)\s*=\s*("([^"]*)"|'([^']*)')/gi)) {
      attrs.set(m[1]!.toLowerCase(), m[3] ?? m[4] ?? "");
    }
    const key = (attrs.get("property") ?? attrs.get("name") ?? attrs.get("itemprop"))?.toLowerCase();
    const content = attrs.get("content");
    if (key && content !== undefined && !metas.has(key)) metas.set(key, content);
  }
  return metas;
}

/** Monta o item do blog a partir do cabeçalho da página do artigo. */
export function parseArticleHead(html: string, entry: SitemapEntry): FeedItem | null {
  const meta = readMetaTags(html);
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const title = htmlToText(meta.get("og:title") ?? titleTag ?? "").slice(0, 300);
  if (!title) return null;
  const published = new Date(meta.get("article:published_time") ?? "");
  const publishedAt = Number.isNaN(published.getTime()) ? entry.lastmod : published;
  if (!publishedAt) return null;
  const description = htmlToText(meta.get("og:description") ?? meta.get("description") ?? "");
  return {
    // O endereço do artigo identifica o item (o feed usa o id interno do Wix; a importação evita duplicar pelo link).
    guid: entry.url.slice(0, 500),
    title,
    link: entry.url,
    summary: description ? truncate(description) : null,
    imageUrl: entry.imageUrl ?? httpsUrl(meta.get("og:image")),
    audioUrl: null,
    durationSeconds: null,
    publishedAt,
  };
}

/** Endereço do mapa de artigos: configurado, ou deduzido do feed do Wix (mesmo site). */
export function blogSitemapUrl(env: { BLOG_FEED_URL?: string; BLOG_SITEMAP_URL?: string }): string | null {
  if (env.BLOG_SITEMAP_URL) return env.BLOG_SITEMAP_URL;
  if (!env.BLOG_FEED_URL) return null;
  try {
    return new URL("/blog-posts-sitemap.xml", env.BLOG_FEED_URL).toString();
  } catch {
    return null;
  }
}
