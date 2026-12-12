import { NextResponse, type NextRequest } from "next/server";
import { fetchFeed, fetchPageHead } from "@/adapters/feeds";
import { getDb } from "@/lib/db";
import { cronAuthorized } from "@/lib/cron";
import { serverEnv } from "@/lib/env";
import { blogSitemapUrl, configuredSources, importBlogArchive, importFeed } from "@/modules/content";

// Feeds + um lote do arquivo do blog cabem com folga no limite do plano gratuito.
export const maxDuration = 60;

/**
 * Rotina agendada (Vercel Cron, uma vez por dia no plano gratuito): importa o
 * blog e o CentauriCast pelos feeds e, depois, um lote de artigos antigos do
 * blog pelo mapa do site (o feed do Wix só traz os 20 mais recentes).
 * Exige o segredo CRON_SECRET no cabeçalho Authorization.
 */
export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  const env = serverEnv();
  const db = getDb();
  const results = [];
  for (const s of configuredSources(env)) results.push(await importFeed(db, fetchFeed, s.source, s.url));
  const sitemap = blogSitemapUrl(env);
  const archive = sitemap
    ? await importBlogArchive(db, { sitemap: fetchFeed, page: fetchPageHead }, sitemap, { maxPages: 50 })
    : null;
  return NextResponse.json({ results, archive }, { headers: { "Cache-Control": "no-store" } });
}
