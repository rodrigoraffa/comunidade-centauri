import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { requireUser } from "@/modules/accounts/session";
import { ForbiddenError } from "@/modules/permissions";
import { getWizardResult } from "@/modules/wizard";
import { deleteWizardAction } from "../actions";

export const metadata: Metadata = { title: "Plano do clube", robots: { index: false } };

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long" });

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className="card space-y-3" aria-labelledby={id}>
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function WizardResultPage({ params }: PageProps<"/assistente/[id]">) {
  const { id } = await params;
  const actor = await requireUser(`/assistente/${id}`);
  let r;
  try {
    r = await getWizardResult(getDb(), actor, id);
  } catch (e) {
    if (e instanceof DomainError || e instanceof ForbiddenError) notFound();
    throw e;
  }
  const { report } = r;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="space-y-2">
        <p className="text-sm text-slate-600">
          <Link href="/assistente" className="link">
            Crie seu clube de astronomia
          </Link>
        </p>
        <h1 className="text-2xl font-bold">Plano do clube: {r.title}</h1>
        <p className="text-sm text-slate-600">Gerado em {fmt(r.createdAt)}.</p>
        <div className="flex flex-wrap gap-2">
          <a href={`/assistente/${r.id}/pdf`} className="btn-primary">
            Baixar relatório em PDF
          </a>
          <Link href="/assistente" className="btn-secondary">
            Responder de novo
          </Link>
        </div>
      </header>

      <Section id="diagnostico" title="1. Diagnóstico">
        <p>
          <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-950">
            {report.diagnosis.readinessLabel}
          </span>{" "}
          {report.diagnosis.readinessText}
        </p>
        <ul className="list-disc space-y-1 pl-5 text-slate-700">
          {report.profile.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        {report.diagnosis.strengths.length ? (
          <>
            <h3 className="font-semibold">Pontos fortes</h3>
            <ul className="list-disc space-y-1 pl-5">
              {report.diagnosis.strengths.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </>
        ) : null}
        {report.diagnosis.attention.length ? (
          <>
            <h3 className="font-semibold">Pontos de atenção</h3>
            <ul className="list-disc space-y-1 pl-5">
              {report.diagnosis.attention.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </>
        ) : null}
      </Section>

      <Section id="organizacao" title="2. Recomendações de organização">
        <ul className="list-disc space-y-1 pl-5">
          {report.organization.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </Section>

      <Section id="atividades" title="3. Sugestões de atividades">
        {report.activities.length === 0 ? (
          <p>
            Nenhuma atividade do catálogo combina com todas as respostas. Fale com a equipe pela Central de Suporte.
          </p>
        ) : (
          <ol className="space-y-3">
            {report.activities.map((a) => (
              <li key={a.title}>
                <h3 className="font-semibold">{a.title}</h3>
                <p>{a.description}</p>
                <p className="text-sm text-slate-600">{a.reason}</p>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section id="materiais" title="4. Materiais recomendados">
        {r.materials.length === 0 ? (
          <p>
            Ainda não há materiais publicados na Biblioteca para estas áreas. Veja a{" "}
            <Link href="/biblioteca" className="link">
              Biblioteca
            </Link>{" "}
            e os{" "}
            <Link href="/makers" className="link">
              Makers
            </Link>
            .
          </p>
        ) : (
          <ul className="space-y-2">
            {r.materials.map((m) => (
              <li key={m.slug}>
                <Link href={`/${m.kind === "maker" ? "makers" : "biblioteca"}/${m.slug}`} className="link font-medium">
                  {m.title}
                </Link>
                <span className="text-sm text-slate-600">
                  {" "}
                  · {m.category}
                  {m.educationLevel ? ` · ${m.educationLevel}` : ""}
                </span>
                <p className="text-sm">{m.summary}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="projetos" title="5. Sugestões de projetos">
        <ol className="space-y-3">
          {report.projects.map((p) => (
            <li key={p.title}>
              <h3 className="font-semibold">{p.title}</h3>
              <p>{p.description}</p>
              <p className="text-sm text-slate-600">{p.reason}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="cronograma" title="6. Cronograma inicial">
        <p>
          Encontros: <strong>{report.meeting.frequency.toLowerCase()}</strong>, de {report.meeting.duration}.
        </p>
        {report.schedule.map((s) => (
          <div key={s.period}>
            <h3 className="font-semibold">{s.period}</h3>
            <ul className="list-disc space-y-1 pl-5">
              {s.items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        ))}
      </Section>

      <Section id="plano" title="7. Plano de implantação">
        {report.plan.map((s) => (
          <div key={s.title}>
            <h3 className="font-semibold">{s.title}</h3>
            <ul className="list-disc space-y-1 pl-5">
              {s.steps.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        ))}
      </Section>

      <section aria-labelledby="proximo-passo" className="starfield space-y-3 rounded-2xl p-6 text-white">
        <h2 id="proximo-passo" className="text-lg font-semibold">
          Próximo passo: traga o clube para a rede
        </h2>
        <p className="text-sm text-brand-100">
          Quando o clube estiver funcionando, peça o cadastro na Comunidade Centauri. A entrada não tem custo: o Clube
          Centauri envia o formulário ao responsável e a equipe aprova.
        </p>
        <Link
          href="/cadastrar-organizacao"
          className="inline-flex items-center gap-2 rounded-md bg-star-400 px-5 py-2.5 font-semibold text-brand-900 hover:bg-star-500"
        >
          Pedir cadastro do clube
        </Link>
      </section>

      <footer className="space-y-2 text-sm text-slate-600">
        <p>
          Regras do assistente: versão {report.rulesVersion}. Dúvidas? Abra um chamado na{" "}
          <Link href="/suporte/novo?categoria=clubs" className="link">
            Central de Suporte
          </Link>
          .
        </p>
        <InlineAction
          action={deleteWizardAction}
          fields={{ id: r.id }}
          label="Apagar este relatório"
          variant="danger"
        />
      </footer>
    </div>
  );
}
