import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { ANONYMOUS } from "@/modules/permissions";
import { searchSite } from "@/modules/search";

/**
 * Autocompletar da caixa de busca do cabeçalho (D-049). Aberta a visitantes (prefixo /api/), mas
 * cada resultado passa pelas regras de acesso de quem pediu: visitante só recebe o que é público.
 */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 200);
  const actor = await getCurrentActor().catch(() => ANONYMOUS);
  try {
    const data = await searchSite(getDb(), actor, q, { perGroup: 4 });
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("busca: falha ao consultar", err);
    return NextResponse.json({ query: q, results: [] }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
