import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ReportPdf } from "@/lib/pdf";
import { getCurrentActor } from "@/modules/accounts/session";
import { getWizardResult } from "@/modules/wizard";

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long" });

/** Relatório personalizado em PDF (Documento Mestre 5.5, item 8). Só para quem respondeu. */
export async function GET(request: Request, ctx: RouteContext<"/assistente/[id]/pdf">) {
  const { id } = await ctx.params;
  const actor = await getCurrentActor();
  if (!actor.userId) return NextResponse.redirect(new URL(`/entrar?next=/assistente/${id}`, request.url), 303);
  let r;
  try {
    r = await getWizardResult(getDb(), actor, id);
  } catch {
    return new NextResponse("Relatório não encontrado.", { status: 404 });
  }
  const { report } = r;
  const pdf = await ReportPdf.create({
    title: `Plano do clube: ${r.title}`,
    subtitle: `Assistente de Criação de Clubes · Comunidade Centauri · ${fmt(r.createdAt)}`,
    footer: `Comunidade Centauri · regras ${report.rulesVersion}`,
  });

  pdf.heading("1. Diagnóstico");
  pdf.paragraph(`${report.diagnosis.readinessLabel}. ${report.diagnosis.readinessText}`);
  pdf.bullets(report.profile);
  if (report.diagnosis.strengths.length) {
    pdf.subheading("Pontos fortes");
    pdf.bullets(report.diagnosis.strengths);
  }
  if (report.diagnosis.attention.length) {
    pdf.subheading("Pontos de atenção");
    pdf.bullets(report.diagnosis.attention);
  }

  pdf.heading("2. Recomendações de organização");
  pdf.bullets(report.organization);

  pdf.heading("3. Sugestões de atividades");
  report.activities.forEach((a, i) => {
    pdf.subheading(`${i + 1}. ${a.title}`);
    pdf.paragraph(a.description);
    pdf.paragraph(a.reason, true);
  });

  pdf.heading("4. Materiais recomendados");
  if (r.materials.length === 0) {
    pdf.paragraph(
      "Ainda não há materiais publicados na Biblioteca para estas áreas. Consulte a Biblioteca e os Makers.",
    );
  } else {
    pdf.bullets(
      r.materials.map(
        (m) => `${m.title} (${m.category}) — ${m.summary} [/${m.kind === "maker" ? "makers" : "biblioteca"}/${m.slug}]`,
      ),
    );
  }

  pdf.heading("5. Sugestões de projetos");
  report.projects.forEach((p, i) => {
    pdf.subheading(`${i + 1}. ${p.title}`);
    pdf.paragraph(p.description);
    pdf.paragraph(p.reason, true);
  });

  pdf.heading("6. Cronograma inicial");
  pdf.paragraph(`Encontros: ${report.meeting.frequency.toLowerCase()}, de ${report.meeting.duration}.`);
  for (const s of report.schedule) {
    pdf.subheading(s.period);
    pdf.bullets(s.items);
  }

  pdf.heading("7. Plano de implantação");
  for (const s of report.plan) {
    pdf.subheading(s.title);
    pdf.bullets(s.steps);
  }

  const bytes = await pdf.bytes();
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="plano-do-clube.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
