import { NextResponse } from "next/server";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { attachmentLink } from "@/modules/support";

/** Confere quem pode ver o chamado e redireciona para um link temporário do anexo. */
export async function GET(request: Request, ctx: RouteContext<"/suporte/anexo/[id]">) {
  const { id } = await ctx.params;
  const storage = getFileStorage("tickets");
  const actor = await getCurrentActor();
  if (!storage || !actor.userId) return NextResponse.redirect(new URL("/suporte", request.url), 303);
  try {
    const url = await attachmentLink(getDb(), storage, actor, id);
    return NextResponse.redirect(url, { status: 303, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.redirect(new URL("/acesso-negado", request.url), 303);
  }
}
