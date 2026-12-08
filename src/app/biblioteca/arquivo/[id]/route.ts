import { NextResponse, type NextRequest } from "next/server";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { safeNextPath } from "@/lib/redirect";
import { getCurrentActor } from "@/modules/accounts/session";
import { downloadLink } from "@/modules/library";
import { ForbiddenError } from "@/modules/permissions";

/** Download: confere a permissão e redireciona para um link assinado de 60 segundos. */
export async function GET(request: NextRequest, ctx: RouteContext<"/biblioteca/arquivo/[id]">) {
  const { id } = await ctx.params;
  const storage = getFileStorage();
  if (!storage) return new NextResponse("Downloads indisponíveis neste ambiente.", { status: 503 });
  const actor = await getCurrentActor();
  try {
    const url = await downloadLink(getDb(), storage, actor, id);
    return NextResponse.redirect(url, { status: 303, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof ForbiddenError) {
      const back = safeNextPath(request.nextUrl.searchParams.get("de"), "/biblioteca");
      const target = actor.userId ? "/acesso-negado" : `/entrar?next=${encodeURIComponent(back)}`;
      return NextResponse.redirect(new URL(target, request.url), 303);
    }
    if (e instanceof DomainError) return new NextResponse(e.message, { status: 404 });
    throw e;
  }
}
