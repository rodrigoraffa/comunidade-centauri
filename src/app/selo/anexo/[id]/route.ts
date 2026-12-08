import { NextResponse } from "next/server";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { sealAttachmentLink } from "@/modules/seal";

/** Confere quem pode ver o pedido e redireciona para um link temporário do arquivo. */
export async function GET(request: Request, ctx: RouteContext<"/selo/anexo/[id]">) {
  const { id } = await ctx.params;
  const storage = getFileStorage("seal");
  const actor = await getCurrentActor();
  if (!storage || !actor.userId) return NextResponse.redirect(new URL("/selo", request.url), 303);
  try {
    const url = await sealAttachmentLink(getDb(), storage, actor, id);
    return NextResponse.redirect(url, { status: 303, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.redirect(new URL("/acesso-negado", request.url), 303);
  }
}
