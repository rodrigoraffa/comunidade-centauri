import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { certificatePdf } from "@/lib/pdf";
import { getCurrentActor } from "@/modules/accounts/session";
import { certificateBody, formatDay, getCertificateForDownload } from "@/modules/courses";

/** PDF do certificado: só para o titular (ou a administração). */
export async function GET(request: Request, ctx: RouteContext<"/certificados/[code]/pdf">) {
  const { code } = await ctx.params;
  const actor = await getCurrentActor();
  if (!actor.userId) return NextResponse.redirect(new URL(`/entrar?next=/conta/cursos`, request.url), 303);
  let c;
  try {
    c = await getCertificateForDownload(getDb(), actor, code);
  } catch {
    return new NextResponse("Certificado não encontrado.", { status: 404 });
  }
  const bytes = await certificatePdf({
    holderName: c.holderName,
    body: certificateBody(c),
    code: c.code,
    validationUrl: siteUrl(`/certificados/${c.code}`),
    issuedOn: `Emitido em ${formatDay(c.issuedAt)}`,
  });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="certificado-${c.code}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
