import { XMLParser } from "fast-xml-parser";

/**
 * Leitura dos feeds RSS do blog (Wix) e do CentauriCast (Spotify for Creators).
 * Função pura: recebe o XML e devolve itens normalizados. Guardamos só título,
 * resumo curto, imagem e link para o original (não copiamos o texto completo).
 */

export interface FeedItem {
  guid: string;
  title: string;
  link: string;
  summary: string | null;
  imageUrl: string | null;
  audioUrl: string | null;
  durationSeconds: number | null;
  publishedAt: Date;
}

const SUMMARY_MAX = 600;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  cdataPropName: "#cdata",
  // Segurança: sem entidades externas/expansão (evita ataques de entidade).
  processEntities: true,
  htmlEntities: false,
  isArray: (name) => name === "item" || name === "enclosure" || name === "media:content",
});

type Node = string | number | { "#text"?: string; "#cdata"?: string; [k: string]: unknown } | undefined;

function text(n: unknown): string {
  if (n === undefined || n === null) return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return text(n[0]);
  const o = n as Exclude<Node, string | number | undefined>;
  return String(o["#cdata"] ?? o["#text"] ?? "");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Remove marcação HTML e decodifica entidades: o resultado é exibido como texto. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " ";
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t ]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

export function truncate(s: string, max = SUMMARY_MAX): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Só endereços https (o banco também exige). */
export function httpsUrl(v: unknown): string | null {
  const s = text(v).trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** itunes:duration: "HH:MM:SS", "MM:SS" ou segundos. */
export function parseDuration(v: unknown): number | null {
  const s = text(v).trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  const parts = s.split(":").map((p) => parseInt(p, 10));
  if (parts.some((p) => !Number.isFinite(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

function attr(n: unknown, name: string): string | undefined {
  if (!n || typeof n !== "object") return undefined;
  const v = (n as Record<string, unknown>)[`@_${name}`];
  return typeof v === "string" ? v : undefined;
}

export function parseFeed(xml: string): FeedItem[] {
  // Feeds legítimos não precisam de DTD; recusar evita expansão maliciosa de entidades.
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("Feed RSS inválido: DTD não é aceito.");
  const doc = parser.parse(xml) as { rss?: { channel?: Record<string, unknown> } };
  const channel = doc.rss?.channel;
  if (!channel) throw new Error("Feed RSS inválido: canal não encontrado.");
  const channelImage =
    httpsUrl(attr(channel["itunes:image"], "href")) ?? httpsUrl((channel.image as { url?: unknown })?.url);
  const items = (channel.item as Record<string, unknown>[] | undefined) ?? [];
  const out: FeedItem[] = [];
  for (const it of items) {
    const link = httpsUrl(it.link);
    const guid = text(it.guid).trim() || link;
    const title = htmlToText(text(it.title)).slice(0, 300);
    const date = new Date(text(it.pubDate));
    if (!guid || !link || !title || Number.isNaN(date.getTime())) continue;
    const enclosures = (it.enclosure as unknown[] | undefined) ?? [];
    const audio = enclosures.find((e) => attr(e, "type")?.startsWith("audio/"));
    const imageEnclosure = enclosures.find((e) => attr(e, "type")?.startsWith("image/"));
    const media = ((it["media:content"] as unknown[] | undefined) ?? []).find((m) =>
      (attr(m, "medium") ?? attr(m, "type") ?? "image").startsWith("image"),
    );
    const description = text(it["content:encoded"]) || text(it.description) || text(it["itunes:summary"]);
    const summary = description ? truncate(htmlToText(description)) : null;
    out.push({
      guid: guid.slice(0, 500),
      title,
      link,
      summary: summary || null,
      imageUrl:
        httpsUrl(attr(it["itunes:image"], "href")) ??
        httpsUrl(attr(imageEnclosure, "url")) ??
        httpsUrl(attr(media, "url")) ??
        channelImage,
      audioUrl: httpsUrl(attr(audio, "url")),
      durationSeconds: parseDuration(it["itunes:duration"]),
      publishedAt: date,
    });
  }
  return out;
}
