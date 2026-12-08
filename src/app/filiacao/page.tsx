import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { getPaymentProvider } from "@/lib/payments";
import { getCurrentActor } from "@/modules/accounts/session";
import { formatBRL, listActivePlans, MODALITY_LABELS, type Modality } from "@/modules/affiliations";

export const metadata: Metadata = { title: "Filiação" };
export const dynamic = "force-dynamic";

const MODALITY_TEXT: Record<Modality, string> = {
  individual:
    "Para quem gosta de ciência, tecnologia e astronomia e quer participar mais da comunidade. Não dá direito ao Selo Centauri.",
  institutional:
    "Para escolas públicas e privadas que querem criar e fortalecer clubes científicos. Os clubes da escola recebem os benefícios. O Selo Centauri depende de avaliação própria.",
  group: "Para clubes de astronomia, grupos de robótica, equipes de foguetes e outros grupos sem vínculo com escola.",
};

const months = (n: number) => (n === 1 ? "1 mês" : n === 12 ? "12 meses" : `${n} meses`);

export default async function AffiliationPage() {
  const [plans, actor] = await Promise.all([listActivePlans(getDb()), getCurrentActor()]);
  const provider = getPaymentProvider();
  const modalities = Object.keys(MODALITY_LABELS) as Modality[];
  return (
    <div className="space-y-8">
      <header className="max-w-3xl space-y-3">
        <h1 className="text-3xl font-bold">Filiação à Comunidade Centauri</h1>
        <p className="text-lg text-slate-700">
          A participação gratuita continua aberta: fóruns públicos, Biblioteca, calendário e grupos. A filiação amplia o
          acesso e ajuda a manter os projetos do Clube de Astronomia Centauri.
        </p>
        {provider?.sandbox ? (
          <p role="note" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
            Ambiente de testes: os pagamentos são simulados e nenhum valor é cobrado.
          </p>
        ) : null}
      </header>

      {plans.length === 0 ? (
        <section className="card max-w-3xl space-y-2">
          <h2 className="text-lg font-semibold">Planos em preparação</h2>
          <p className="text-slate-700">
            Os planos e valores ainda estão sendo definidos pelo Clube Centauri. Enquanto isso, aproveite tudo o que é
            gratuito.
          </p>
        </section>
      ) : null}

      {modalities.map((modality) => {
        const list = plans.filter((p) => p.modality === modality);
        return (
          <section key={modality} aria-labelledby={`m-${modality}`} className="space-y-3">
            <h2 id={`m-${modality}`} className="text-xl font-semibold">
              {MODALITY_LABELS[modality]}
            </h2>
            <p className="max-w-3xl text-slate-700">{MODALITY_TEXT[modality]}</p>
            {list.length === 0 ? (
              <p className="text-sm text-slate-600">Nenhum plano disponível no momento.</p>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((p) => (
                  <li key={p.id} className="card flex flex-col gap-3">
                    <h3 className="text-lg font-semibold text-brand-800">{p.name}</h3>
                    <p>
                      <span className="text-2xl font-bold">{formatBRL(p.priceCents)}</span>{" "}
                      <span className="text-sm text-slate-600">por {months(p.durationMonths)}</span>
                    </p>
                    {p.description ? <p className="text-sm text-slate-700">{p.description}</p> : null}
                    {p.benefits.length > 0 ? (
                      <ul className="list-inside list-disc space-y-1 text-sm">
                        {p.benefits.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    ) : null}
                    <div className="mt-auto">
                      {!provider ? (
                        <p className="text-sm text-slate-600">Contratação disponível em breve.</p>
                      ) : actor.userId ? (
                        <Link href={`/filiacao/contratar/${p.id}`} className="btn-primary inline-block">
                          Contratar
                        </Link>
                      ) : (
                        <Link href={`/entrar?next=/filiacao/contratar/${p.id}`} className="btn-primary inline-block">
                          Entrar para contratar
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <p className="text-sm text-slate-700">
        Dúvidas sobre filiação ou pagamento?{" "}
        <Link href="/suporte/novo?categoria=affiliation" className="link">
          Fale com a equipe
        </Link>
        .
      </p>
    </div>
  );
}
