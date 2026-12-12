import { describe, expect, it } from "vitest";
import { blogSitemapUrl, parseArticleHead, parseSitemap, readMetaTags } from "./sitemap";

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
<url>
  <loc>https://www.clubecentauri.com.br/post/quão-frio-é-o-espaço</loc>
  <lastmod>2026-01-16</lastmod>
  <image:image><image:loc>https://static.wixstatic.com/media/capa.webp</image:loc></image:image>
</url>
<url><loc>https://www.clubecentauri.com.br/post/sem-imagem</loc></url>
<url><loc>https://www.clubecentauri.com.br/post/sem-imagem</loc></url>
<url><loc>http://inseguro.test/post</loc></url>
</urlset>`;

const head = `<!DOCTYPE html><html lang="pt"><head>
<title>Quão frio é o espaço? | Clube</title>
<meta property="og:title" content="Quão frio é o espaço? A física &amp; o universo"/>
<meta content="O quão frio é o espaço? Ele chega ao zero absoluto?" property="og:description">
<meta property="og:image" content="https://static.wixstatic.com/media/og.webp"/>
<meta property="article:published_time" content="2026-01-16T17:44:25.152Z"/>
<meta name="description" content="outra descrição"/>`;

describe("arquivo do blog (mapa do site)", () => {
  it("lê endereços https, sem repetir, com data e imagem", () => {
    const entries = parseSitemap(sitemap);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toEqual({
      url: "https://www.clubecentauri.com.br/post/qu%C3%A3o-frio-%C3%A9-o-espa%C3%A7o",
      lastmod: new Date("2026-01-16"),
      imageUrl: "https://static.wixstatic.com/media/capa.webp",
    });
    expect(entries[1]).toMatchObject({ lastmod: null, imageUrl: null });
  });

  it("recusa DTD e documento que não é mapa do site", () => {
    expect(() => parseSitemap('<!DOCTYPE x [<!ENTITY a "b">]><urlset/>')).toThrow(/DTD/);
    expect(() => parseSitemap("<html>fora do ar</html>")).toThrow(/inválido/);
  });

  it("lê metadados em qualquer ordem de atributos", () => {
    const meta = readMetaTags(head);
    expect(meta.get("og:description")).toBe("O quão frio é o espaço? Ele chega ao zero absoluto?");
    expect(meta.get("description")).toBe("outra descrição");
  });

  it("monta o artigo com título, resumo, imagem do mapa e data de publicação", () => {
    const [entry] = parseSitemap(sitemap);
    const item = parseArticleHead(head, entry!);
    expect(item).toEqual({
      guid: entry!.url,
      title: "Quão frio é o espaço? A física & o universo",
      link: entry!.url,
      summary: "O quão frio é o espaço? Ele chega ao zero absoluto?",
      imageUrl: "https://static.wixstatic.com/media/capa.webp",
      audioUrl: null,
      durationSeconds: null,
      publishedAt: new Date("2026-01-16T17:44:25.152Z"),
    });
  });

  it("sem título ou sem data, o artigo fica de fora", () => {
    const entry = { url: "https://x.test/post/a", lastmod: null, imageUrl: null };
    expect(parseArticleHead("<head></head>", entry)).toBeNull();
    expect(parseArticleHead('<meta property="og:title" content="Só título">', entry)).toBeNull();
    const withLastmod = { ...entry, lastmod: new Date("2025-05-01") };
    expect(parseArticleHead('<meta property="og:title" content="Só título">', withLastmod)?.publishedAt).toEqual(
      new Date("2025-05-01"),
    );
  });

  it("deduz o mapa do site a partir do feed, ou usa o configurado", () => {
    expect(blogSitemapUrl({ BLOG_FEED_URL: "https://www.clubecentauri.com.br/blog-feed.xml" })).toBe(
      "https://www.clubecentauri.com.br/blog-posts-sitemap.xml",
    );
    expect(blogSitemapUrl({ BLOG_SITEMAP_URL: "https://x.test/s.xml", BLOG_FEED_URL: "https://y.test/f" })).toBe(
      "https://x.test/s.xml",
    );
    expect(blogSitemapUrl({})).toBeNull();
  });
});
