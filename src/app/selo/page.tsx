import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Hidden } from "@/components/form";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { formatDay } from "@/modules/courses";
import {
  activeSealVersion,
  APPLICATION_STATUS_LABELS,
  listActiveAwards,
  myAssignments,
  mySealSchools,
} from "@/modules/seal";
import { startApplicationAction } from "./actions";

export const metadata: Metadata = {
  title: "Selo Centauri",
  description: "Reconhecimento para escolas filiadas com clubes científicos organizados, contínuos e de qualidade.",
};
export const dynamic = "force-dynamic";

const STAGE = { initial: "Avaliação", tiebreak: "Desempate", appeal: "Recurso" } as const;

export default async function SealPage() {
  const db = getDb();
  const actor = await getCurrentActor();
  const [version, awards, schools, assignments] = await Promise.all([
    activeSealVersion(db),
    listActiveAwards(db),
    mySealSchools(db, actor),
    myAssignments(db, actor),
  ]);
  const maxScore = version?.criteria.reduce((s, c) => s + c.points, 0) ?? 0;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Selo Centauri de Qualidade</h1>
        <p className="text-slate-700">
          Reconhecimento para escolas que desenvolvem clubes e projetos científicos com organização, continuidade e
          qualidade educacional. Só escolas filiadas pedem avaliação, a filiação não garante o Selo e a avaliação é
          feita por avaliadores independentes.
        </p>
        <p>
          <Link href="/selo/verificar" className="link">
            Verificar um Selo pelo código
          </Link>
        </p>
      </header>

      {assignments.length > 0 ? (
        <section className="card space-y-2" aria-labelledby="avaliacoes">
          <h2 id="avaliacoes" className="text-lg font-semibold">
            Minhas avaliações
          </h2>
          <ul className="space-y-1">
            {assignments.map((a) => (
              <li key={a.reviewId}>
                <Link href={`/selo/pedido/${a.applicationId}`} className="link">
                  {a.school}
                </Link>{" "}
                <span className="text-sm text-slate-600">
                  · {STAGE[a.stage]} · {a.submittedAt ? "enviada" : "pendente"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {schools.length > 0 ? (
        <section className="card space-y-3" aria-labelledby="escolas">
          <h2 id="escolas" className="text-lg font-semibold">
            Suas escolas
          </h2>
          {schools.map((s) => {
            const open = s.applications.find((a) =>
              ["draft", "submitted", "returned", "in_review", "appealed"].includes(a.status),
            );
            return (
              <div key={s.id} className="space-y-2 border-t border-slate-100 pt-3 first:border-0 first:pt-0">
                <h3 className="font-semibold">{s.name}</h3>
                {s.award ? (
                  <p>
                    Selo vigente: <strong>{s.award.level}</strong> até {formatDay(s.award.validUntil)} · código{" "}
                    <Link href={`/selo/verificar/${s.award.code}`} className="link font-mono">
                      {s.award.code}
                    </Link>
                  </p>
                ) : null}
                {s.applications.length > 0 ? (
                  <ul className="space-y-1 text-sm">
                    {s.applications.map((a) => (
                      <li key={a.id}>
                        <Link href={`/selo/pedido/${a.id}`} className="link">
                          Pedido de {formatDay(a.createdAt)}
                        </Link>{" "}
                        · {APPLICATION_STATUS_LABELS[a.status]}
                        {a.level ? ` · ${a.level}` : ""}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {open ? null : !version ? (
                  <p className="text-sm text-slate-600">Os pedidos abrem quando os critérios forem aprovados.</p>
                ) : !s.hasActiveAffiliation ? (
                  <p className="text-sm">
                    Para pedir a avaliação, a escola precisa de{" "}
                    <Link href="/filiacao" className="link">
                      filiação institucional ativa
                    </Link>
                    .
                  </p>
                ) : s.canRequest ? (
                  <ActionForm action={startApplicationAction} submitLabel="Pedir avaliação do Selo">
                    <Hidden values={{ schoolId: s.id }} />
                  </ActionForm>
                ) : null}
              </div>
            );
          })}
        </section>
      ) : null}

      <section className="card space-y-3" aria-labelledby="criterios">
        <h2 id="criterios" className="text-lg font-semibold">
          Critérios
        </h2>
        {!version ? (
          <p>
            Os critérios do Selo estão em definição e serão publicados aqui depois da aprovação do Clube de Astronomia
            Centauri.
          </p>
        ) : (
          <>
            <p className="text-sm text-slate-600">
              {version.title} · em vigor desde {formatDay(version.approvedAt!)} · total de {maxScore} pontos · validade
              de {version.validityMonths} meses · recurso em até {version.appealDays} dias.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="py-1 pr-3">#</th>
                    <th className="py-1 pr-3">Critério</th>
                    <th className="py-1 pr-3">Pontos</th>
                    <th className="py-1">Evidências</th>
                  </tr>
                </thead>
                <tbody>
                  {version.criteria.map((c) => (
                    <tr key={c.id} className="border-b border-slate-100 align-top">
                      <td className="py-1 pr-3">{c.position}</td>
                      <td className="py-1 pr-3">
                        <strong>{c.title}</strong>
                        {c.mandatory ? " (obrigatório)" : ""}
                        {c.description ? <p>{c.description}</p> : null}
                      </td>
                      <td className="py-1 pr-3">{c.points}</td>
                      <td className="py-1">{c.evidenceHint}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3 className="font-semibold">Níveis</h3>
            <ul className="list-disc pl-5">
              {version.levels.map((l) => (
                <li key={l.name}>
                  {l.name}: a partir de {l.minScore} pontos
                </li>
              ))}
            </ul>
            <p className="text-sm text-slate-600">
              Cada critério recebe “não atende” (0), “atende parcialmente” (metade dos pontos) ou “atende plenamente”
              (todos os pontos). Critério obrigatório sem pontuação impede o Selo.
            </p>
          </>
        )}
      </section>

      <section className="card space-y-2" aria-labelledby="escolas-selo">
        <h2 id="escolas-selo" className="text-lg font-semibold">
          Escolas com Selo vigente
        </h2>
        {awards.length === 0 ? (
          <p>Nenhuma escola recebeu o Selo ainda.</p>
        ) : (
          <ul className="space-y-1">
            {awards.map((a) => (
              <li key={a.code}>
                <Link href={`/o/${a.slug}`} className="link">
                  {a.school}
                </Link>{" "}
                · {a.level} · válido até {formatDay(a.validUntil)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
