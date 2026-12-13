import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { campaignCertificatePdf } from "@/lib/pdf";
import { getCurrentActor } from "@/modules/accounts/session";
import { getCampaignCertificateForDownload } from "@/modules/planetary-defense";

/** PDF do certificado da Defesa Planetária: só o titular (ou a coordenação). */
export async function GET(request: Request, ctx: RouteContext<"/defesa-planetaria/certificados/[code]/pdf">) {
  const { code } = await ctx.params;
  const actor = await getCurrentActor();
  if (!actor.userId)
    return NextResponse.redirect(new URL("/entrar?next=/defesa-planetaria/certificados", request.url), 303);
  let c;
  try {
    c = await getCampaignCertificateForDownload(getDb(), actor, code);
  } catch {
    return new NextResponse("Certificado não encontrado.", { status: 404 });
  }
  // Logo do Clube (arquivo público do próprio site); sem ele, o PDF sai só com texto.
  const logoPng = await fetch(new URL("/logo-centauri.png", request.url))
    .then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : null))
    .catch(() => null);
  const bytes = await campaignCertificatePdf({
    holderName: c.holderName,
    body: c.body,
    campaignTitle: c.campaignTitle,
    code: c.code,
    validationUrl: siteUrl(`/certificados/${c.code}`),
    issuedOn: `Emitido em ${c.issuedAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long" })}`,
    signerName: c.signerName,
    signerRole: c.signerRole,
    partnerLine: c.partnerLine,
    logoPng,
  });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="certificado-defesa-planetaria-${c.code}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
