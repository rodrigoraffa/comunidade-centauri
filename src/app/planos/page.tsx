import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { instagramSubscribeUrl, publishedFaqs, supporterPriceNote } from "@/modules/site";
import { instagramPlan } from "@/modules/supporters";

export const metadata: Metadata = {
  title: "Planos",
  description:
    "Explorador gratuito ou Membro Apoiador pelo Instagram. Clubes e escolas entram na rede por solicitação.",
};

/** Benefícios do plano gratuito: o que qualquer conta já tem hoje (D-040). */
const EXPLORER_BENEFITS = [
  "Cadastro e perfil individual",
  "Fóruns públicos",
  "Calendário astronômico",
  "Materiais gratuitos da Biblioteca",
  "Cursos e atividades abertas",
  "Participar de clubes e organizações da rede",
];

/** Se o plano do Instagram ainda não tiver benefícios escritos no painel, mostramos as áreas que já existem. */
const SUPPORTER_FALLBACK = [
  "Tudo do Explorador",
  "Fóruns exclusivos",
  "Biblioteca completa e materiais exclusivos",
  "Centauri Makers completo",
  "Calendário completo",
  "Cursos e eventos exclusivos",
];

export default async function PlansPage() {
  const db = getDb();
  const [actor, plan, url, priceNote, faqs] = await Promise.all([
    getCurrentActor(),
    instagramPlan(db),
    instagramSubscribeUrl(db),
    supporterPriceNote(db),
    publishedFaqs(db, "planos"),
  ]);
  const supporterBenefits = plan && plan.benefits.length > 0 ? plan.benefits : SUPPORTER_FALLBACK;
  const isSupporter = actor.userId !== null && actor.entitlements.supporter;

  return (
    <div className="space-y-12">
      <header className="max-w-3xl space-y-3">
        <h1 className="text-3xl font-bold">Planos da Comunidade Centauri</h1>
        <p className="text-lg text-slate-700">
          Participar é gratuito. A assinatura de Membro Apoiador é individual, feita pelo Instagram do Clube de
          Astronomia Centauri, e libera as áreas exclusivas.
        </p>
      </header>

      <section aria-label="Planos" className="grid gap-6 md:grid-cols-2">
        <article className="card flex flex-col gap-4" aria-labelledby="explorador">
          <span className="icon-tile text-brand-700">
            <Icon name="compass" />
          </span>
          <div>
            <h2 id="explorador" className="text-2xl font-bold">
              Explorador
            </h2>
            <p className="text-lg font-semibold text-brand-800">Gratuito</p>
          </div>
          <ul className="space-y-2 text-sm">
            {EXPLORER_BENEFITS.map((b) => (
              <li key={b} className="flex gap-2">
                <span aria-hidden="true" className="text-brand-700">
                  ✓
                </span>
                {b}
              </li>
            ))}
          </ul>
          <div className="mt-auto">
            {actor.userId ? (
              <p className="text-sm text-slate-600">Você já tem este plano.</p>
            ) : (
              <Link href="/cadastrar" className="btn-secondary inline-block">
                Criar conta gratuita
              </Link>
            )}
          </div>
        </article>

        <article className="card flex flex-col gap-4 border-star-400 ring-2 ring-star-400" aria-labelledby="apoiador">
          <span className="icon-tile text-star-500">
            <Icon name="heart" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Assinatura individual</p>
            <h2 id="apoiador" className="text-2xl font-bold">
              Membro Apoiador
            </h2>
            <p className="text-lg font-semibold text-brand-800">{priceNote ?? "Assinatura pelo Instagram"}</p>
          </div>
          <ul className="space-y-2 text-sm">
            {supporterBenefits.map((b) => (
              <li key={b} className="flex gap-2">
                <span aria-hidden="true" className="text-brand-700">
                  ★
                </span>
                {b}
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-600">
            O pagamento é feito só no Instagram. A equipe confere a assinatura antes de liberar o acesso.
          </p>
          <div className="mt-auto flex flex-wrap gap-3">
            {isSupporter ? (
              <Link href="/painel" className="btn-primary">
                Ir para a área do apoiador
              </Link>
            ) : (
              <>
                {url ? (
                  <a href={url} className="btn-primary" target="_blank" rel="noopener noreferrer">
                    Assinar no Instagram
                  </a>
                ) : null}
                <Link href="/apoiador" className="btn-secondary">
                  Como funciona
                </Link>
              </>
            )}
          </div>
        </article>
      </section>

      <section
        className="card space-y-3 md:flex md:items-center md:justify-between md:gap-6 md:space-y-0"
        aria-labelledby="clubes"
      >
        <div className="max-w-2xl space-y-2">
          <h2 id="clubes" className="text-xl font-semibold">
            Tem um clube científico ou equipe de foguetes?
          </h2>
          <p className="text-slate-700">
            O Clube de Astronomia Centauri recebe solicitações de clubes, escolas, equipes e grupos de estudo que querem
            integrar a rede Comunidade Centauri. A entrada não tem custo e os integrantes não precisam assinar para
            participar das atividades da organização.
          </p>
        </div>
        <Link href="/cadastrar-organizacao" className="btn-secondary shrink-0">
          Conhecer o processo de cadastro
        </Link>
      </section>

      {faqs.length > 0 ? (
        <section className="space-y-3" aria-labelledby="perguntas">
          <h2 id="perguntas" className="text-xl font-semibold">
            Perguntas frequentes
          </h2>
          <div className="space-y-2">
            {faqs.map((f) => (
              <details key={f.id} className="card">
                <summary className="cursor-pointer font-medium">{f.question}</summary>
                <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{f.answer}</p>
              </details>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
