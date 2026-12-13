import { NextResponse, type NextRequest } from "next/server";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { logoContentType } from "@/modules/organizations";
import { can } from "@/modules/permissions";
import { isPublicImage } from "@/modules/planetary-defense";

/**
 * Logos e capas da Defesa Planetária (bucket privado `logos`). Só serve imagens
 * ligadas a um item publicado (logo do parceiro, plataforma ou capa de material).
 */
export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get("p") ?? "";
  const storage = getFileStorage("logos");
  if (!storage) return new NextResponse("Imagens indisponíveis neste ambiente.", { status: 503 });
  const isPublic = await isPublicImage(getDb(), path);
  // A coordenação vê também a prévia de itens ainda não publicados.
  const manager =
    !isPublic && /^org-logos\/[A-Za-z0-9._-]+$/.test(path) && can(await getCurrentActor(), "planetary.manage");
  if (!isPublic && !manager) return new NextResponse("Imagem não encontrada.", { status: 404 });
  const bytes = await storage.read(path);
  if (!bytes) return new NextResponse("Imagem não encontrada.", { status: 404 });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": logoContentType(path),
      // Cada envio usa um nome novo, então o endereço muda quando a imagem muda.
      "Cache-Control": isPublic ? "public, max-age=86400" : "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
