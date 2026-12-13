import { NextResponse, type NextRequest } from "next/server";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { offeringCoverFor } from "@/modules/courses";
import { logoContentType } from "@/modules/organizations";

/** Capa do curso ou evento (bucket privado `logos`), com a mesma visibilidade da página (D-048). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const storage = getFileStorage("logos");
  if (!storage) return new NextResponse("Imagens indisponíveis neste ambiente.", { status: 503 });
  const cover = await offeringCoverFor(getDb(), await getCurrentActor(), slug);
  if (!cover) return new NextResponse("Imagem não encontrada.", { status: 404 });
  const bytes = await storage.read(cover.path);
  if (!bytes) return new NextResponse("Imagem não encontrada.", { status: 404 });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": logoContentType(cover.path),
      // O site exige conta (D-035), então o cache fica só no navegador de quem viu.
      "Cache-Control": cover.public ? "private, max-age=3600" : "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
