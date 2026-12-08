import { NextResponse, type NextRequest } from "next/server";
import { fetchFeed } from "@/adapters/feeds";
import { getDb } from "@/lib/db";
import { cronAuthorized } from "@/lib/cron";
import { serverEnv } from "@/lib/env";
import { configuredSources, importFeed } from "@/modules/content";

/**
 * Rotina agendada (Vercel Cron, uma vez por dia no plano gratuito): importa o
 * blog e o CentauriCast. Exige o segredo CRON_SECRET no cabeçalho Authorization.
 */
export async function GET(request: NextRequest) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  const env = serverEnv();
  const results = [];
  for (const s of configuredSources(env)) results.push(await importFeed(getDb(), fetchFeed, s.source, s.url));
  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
