import { NextResponse } from "next/server";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { getOrganizationLogo, logoContentType } from "@/modules/organizations";

/**
 * Logo da organização. O bucket é privado: a imagem passa pelo servidor depois
 * da mesma verificação de visibilidade da página (D-033).
 */
export async function GET(_request: Request, ctx: RouteContext<"/o/[slug]/logo">) {
  const { slug } = await ctx.params;
  const storage = getFileStorage("logos");
  if (!storage) return new NextResponse("Logos indisponíveis neste ambiente.", { status: 503 });
  const logo = await getOrganizationLogo(getDb(), await getCurrentActor(), slug);
  if (!logo) return new NextResponse("Logo não encontrado.", { status: 404 });
  const bytes = await storage.read(logo.path);
  if (!bytes) return new NextResponse("Logo não encontrado.", { status: 404 });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": logoContentType(logo.path),
      // O endereço muda quando o logo muda (?v=), então dá para guardar por um dia.
      "Cache-Control": logo.isPublic ? "public, max-age=86400" : "private, max-age=300",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
