import { NextResponse } from "next/server";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { requestLogoPath } from "@/modules/organization-requests";
import { logoContentType } from "@/modules/organizations";

/** Logo de uma solicitação ainda não aprovada: só o responsável e a administração veem. */
export async function GET(_request: Request, ctx: RouteContext<"/cadastrar-organizacao/solicitacao/[id]/logo">) {
  const { id } = await ctx.params;
  const storage = getFileStorage("logos");
  if (!storage) return new NextResponse("Logos indisponíveis neste ambiente.", { status: 503 });
  const path = await requestLogoPath(getDb(), await getCurrentActor(), id);
  const bytes = path ? await storage.read(path) : null;
  if (!path || !bytes) return new NextResponse("Logo não encontrado.", { status: 404 });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": logoContentType(path),
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
