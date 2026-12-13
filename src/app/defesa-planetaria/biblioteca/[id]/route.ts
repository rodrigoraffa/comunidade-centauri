import { NextResponse, type NextRequest } from "next/server";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { getCurrentActor } from "@/modules/accounts/session";
import { ForbiddenError } from "@/modules/permissions";
import { openResource } from "@/modules/planetary-defense";

/** Abre um material: registra o acesso e redireciona (link assinado de 60 s ou link externo). */
export async function GET(request: NextRequest, ctx: RouteContext<"/defesa-planetaria/biblioteca/[id]">) {
  const { id } = await ctx.params;
  const actor = await getCurrentActor();
  try {
    const url = await openResource(getDb(), getFileStorage(), actor, id);
    return NextResponse.redirect(url, { status: 303, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof ForbiddenError)
      return NextResponse.redirect(new URL("/entrar?next=/defesa-planetaria/biblioteca", request.url), 303);
    if (e instanceof DomainError) return new NextResponse(e.message, { status: 404 });
    throw e;
  }
}
