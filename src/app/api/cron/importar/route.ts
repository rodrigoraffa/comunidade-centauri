import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { fetchFeed } from "@/adapters/feeds";
import { getDb } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { configuredSources, importFeed } from "@/modules/content";

/**
 * Rotina agendada (Vercel Cron, uma vez por dia no plano gratuito): importa o
 * blog e o CentauriCast. Exige o segredo CRON_SECRET no cabeçalho Authorization.
 */
export async function GET(request: NextRequest) {
  const env = serverEnv();
  const expected = env.CRON_SECRET ? Buffer.from(`Bearer ${env.CRON_SECRET}`) : null;
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  if (!expected || got.length !== expected.length || !timingSafeEqual(got, expected)) {
    return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  }
  const results = [];
  for (const s of configuredSources(env)) results.push(await importFeed(getDb(), fetchFeed, s.source, s.url));
  return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
