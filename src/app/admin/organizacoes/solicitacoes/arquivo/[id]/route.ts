import { NextResponse } from "next/server";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { requestFileLink } from "@/modules/organization-requests";

/** Arquivo de solicitação: só a administração Centauri (com 2FA), por link temporário. */
export async function GET(request: Request, ctx: RouteContext<"/admin/organizacoes/solicitacoes/arquivo/[id]">) {
  const { id } = await ctx.params;
  const actor = await requireAdmin("organization_request.review");
  const storage = getFileStorage("organization-requests");
  if (!storage) return NextResponse.redirect(new URL("/acesso-negado", request.url), 303);
  try {
    const url = await requestFileLink(getDb(), storage, actor, id);
    return NextResponse.redirect(url, { status: 303, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.redirect(new URL("/acesso-negado", request.url), 303);
  }
}
