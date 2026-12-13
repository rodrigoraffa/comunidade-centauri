import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ActionForm, Field } from "@/components/form";
import { Icon, type IconName } from "@/components/icons";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { instagramSubscribeUrl, publishedFaqs, supporterPriceNote } from "@/modules/site";
import { HISTORY_EVENT_LABELS, instagramPlan, mySupporterStatus, signupInstagramHandle } from "@/modules/supporters";
import { cancelSupporterRequestAction, requestSupporterLinkAction } from "./actions";

export const metadata: Metadata = {
  title: "Membro Apoiador",
  description:
    "Assine o Clube de Astronomia Centauri pelo Instagram e libere fóruns exclusivos, a Biblioteca completa, o Centauri Makers, o calendário completo e a sua carteirinha virtual.",
};

const fmtDate = (d: Date | null | undefined) =>
  d ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" }).format(d) : "";

/** Trajetória do Clube (mesmos números da página inicial). */
const TRAJECTORY = [
  { value: "Desde 2015", label: "divulgando astronomia" },
  { value: "40+", label: "escolas visitadas" },
  { value: "50 mil+", label: "seguidores no Instagram" },
];

/**
 * O que a assinatura libera hoje. Só áreas que já existem na plataforma (as mesmas do /painel);
 * cada página confere a permissão no servidor.
 */
const UNLOCKS: { title: string; text: string; icon: IconName }[] = [
  {
    title: "Fóruns exclusivos",
    text: "Conversas, dúvidas e projetos só entre Membros Apoiadores e a equipe do Clube Centauri.",
    icon: "message",
  },
  {
    title: "Biblioteca completa",
    text: "Baixe os materiais exclusivos, além dos abertos a todos: guias, roteiros e atividades revisados pela equipe.",
    icon: "book",
  },
  {
    title: "Centauri Makers completo",
    text: "Passo a passo, lista de materiais e arquivos dos projetos práticos de ciência e construção.",
    icon: "wrench",
  },
  {
    title: "Calendário completo",
    text: "Todos os meses do ano e os eventos da comunidade, calculados para a sua cidade.",
    icon: "calendar",
  },
  {
    title: "Cursos e eventos exclusivos",
    text: "Inscrições reservadas para Membros Apoiadores, com certificado validável.",
    icon: "cap",
  },
  {
    title: "Carteirinha virtual",
    text: "Sua carteirinha de Membro Apoiador com o selo do Clube, para mostrar com orgulho.",
    icon: "award",
  },
  {
    title: "Painel do apoiador",
    text: "Um lugar só para você, com atalhos para todas as áreas exclusivas e a situação da sua assinatura.",
    icon: "compass",
  },
  {
    title: "Apoie a missão do Clube",
    text: "Você passa a fazer parte de quem mantém viva a divulgação científica do Clube Centauri.",
    icon: "heart",
  },
];

/** Comparação com a conta gratuita (D-040). */
const COMPARE: { item: string; free: string | boolean; supporter: string | boolean }[] = [
  { item: "Fóruns públicos", free: true, supporter: true },
  { item: "Fóruns exclusivos", free: false, supporter: true },
  { item: "Biblioteca", free: "Materiais gratuitos", supporter: "Completa, com exclusivos" },
  { item: "Centauri Makers", free: "Resumo dos projetos", supporter: "Passo a passo e arquivos" },
  { item: "Calendário astronômico", free: "Mês atual e o seguinte", supporter: "Ano completo" },
  { item: "Cursos e eventos", free: "Abertos", supporter: "Abertos e exclusivos" },
  { item: "Carteirinha virtual", free: false, supporter: true },
  { item: "Painel do apoiador", free: false, supporter: true },
];

const REASONS: { title: string; text: string; icon: IconName }[] = [
  {
    title: "Você mantém a ciência acessível",
    text: "Grande parte da Comunidade Centauri é aberta: calendário, notícias, catálogo da Biblioteca, cursos abertos. Quem assina é quem mantém isso no ar para todo mundo.",
    icon: "sparkles",
  },
  {
    title: "Você leva astronomia para as escolas",
    text: "Desde 2015 o Clube já visitou mais de 40 escolas. A assinatura ajuda o Clube a seguir com a divulgação científica e a apoiar clubes de ciência pelo país.",
    icon: "school",
  },
  {
    title: "Você aprende mais, e com quem entende",
    text: "Materiais revisados, projetos práticos e conversas com a equipe do Clube. Nada de começar do zero.",
    icon: "telescope",
  },
];

const AUDIENCES: { title: string; text: string; icon: IconName }[] = [
  {
    title: "Curiosos e astrônomos amadores",
    text: "Saiba o que observar em cada noite, monte seus projetos e converse com quem também olha para cima.",
    icon: "telescope",
  },
  {
    title: "Professores",
    text: "Roteiros de observação, atividades prontas e projetos Makers para levar à sala de aula.",
    icon: "user",
  },
  {
    title: "Estudantes",
    text: "Aprofunde o que viu na escola com materiais, cursos e uma comunidade que adora ciência.",
    icon: "cap",
  },
  {
    title: "Líderes de clubes científicos",
    text: "Ideias de atividades, calendário do ano todo e troca de experiências com outros clubes.",
    icon: "users",
  },
];

const STEPS = [
  {
    title: "Assine no Instagram",
    text: "Toque em Assinar no perfil do Clube Centauri. O pagamento é feito pelo Instagram.",
  },
  { title: "Crie sua conta grátis", text: "Cadastre-se na Comunidade Centauri, ou entre se já tiver conta." },
  { title: "Informe o seu @", text: "Diga qual perfil assinou e mande por DM ao Clube o código que vamos mostrar." },
  { title: "Explore tudo", text: "A equipe confere a assinatura e libera as áreas exclusivas para você." },
];

const TRUST: { title: string; text: string }[] = [
  {
    title: "Pagamento só pelo Instagram",
    text: "A Comunidade Centauri não faz cobranças e não pede dados de pagamento.",
  },
  {
    title: "Você controla a assinatura",
    text: "A assinatura é gerenciada no próprio Instagram, onde você acompanha e cancela quando quiser.",
  },
  {
    title: "Seus dados protegidos",
    text: "Nunca pedimos sua senha do Instagram nem códigos de acesso. A equipe confere cada vinculação.",
  },
];

const ctaPrimary =
  "inline-flex items-center justify-center gap-2 rounded-md bg-star-400 px-6 py-3 font-semibold text-brand-900 hover:bg-star-500";
const ctaOutline =
  "inline-flex items-center justify-center gap-2 rounded-md border border-white/60 px-6 py-3 font-semibold text-white hover:bg-white/10";

export default async function SupporterPage() {
  const db = getDb();
  const actor = await getCurrentActor();
  const [plan, status, savedHandle, instagramUrl, priceNote, faqs] = await Promise.all([
    instagramPlan(db),
    mySupporterStatus(db, actor),
    signupInstagramHandle(db, actor),
    instagramSubscribeUrl(db),
    supporterPriceNote(db),
    publishedFaqs(db, "apoiador"),
  ]);
  const req = status?.request;
  const aff = status?.affiliation;
  const active = Boolean(status?.active && aff);

  return (
    <div className="space-y-16">
      {/* Topo: promessa + chamada principal */}
      <section aria-labelledby="apoiador-titulo" className="full-bleed starfield -mt-8 text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center px-4 pb-16 pt-14 text-center sm:pt-20">
          <Image
            src="/logo-centauri-brilho.png"
            alt="Logo do Clube de Astronomia Centauri"
            width={160}
            height={160}
            className="-my-8 h-32 w-32 sm:-my-10 sm:h-40 sm:w-40"
            priority
          />
          <p className="pill mt-6">
            <Icon name="heart" className="h-4 w-4" />
            Assinatura mensal pelo Instagram
          </p>
          <h1 id="apoiador-titulo" className="display mt-5 text-5xl sm:text-7xl">
            <span className="block text-star-400">Membro Apoiador</span>
            <span className="mt-1 block text-3xl sm:text-5xl">O universo inteiro da Comunidade Centauri</span>
          </h1>
          <p className="mt-6 max-w-2xl text-xl font-medium">
            Você já acompanha o Clube no Instagram. Agora leve a astronomia além do feed.
          </p>
          <p className="mt-3 max-w-2xl text-lg text-brand-100">
            Assinando o Clube de Astronomia Centauri, você libera fóruns exclusivos, a Biblioteca completa, o Centauri
            Makers, o calendário do ano inteiro e a sua carteirinha virtual. E ainda mantém viva a divulgação científica
            que chega a escolas de todo o país.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            {active ? (
              <Link href="/painel" className={ctaPrimary}>
                Ir para a área do apoiador
                <Icon name="arrow" className="h-4 w-4" />
              </Link>
            ) : (
              <>
                {instagramUrl ? (
                  <a href={instagramUrl} className={ctaPrimary} target="_blank" rel="noopener noreferrer">
                    Quero ser Membro Apoiador
                    <span className="sr-only">(abre o Instagram em nova aba)</span>
                    <Icon name="arrow" className="h-4 w-4" />
                  </a>
                ) : null}
                <a href="#assinar" className={ctaOutline}>
                  Já assinei: ativar meu acesso
                </a>
              </>
            )}
          </div>
          {priceNote && !active ? <p className="mt-4 font-semibold text-star-400">{priceNote}</p> : null}
          <div className="mt-14 w-full max-w-3xl border-t border-white/15 pt-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-100">
              A trajetória do Clube de Astronomia Centauri
            </p>
            <dl className="mt-5 grid gap-6 sm:grid-cols-3">
              {TRAJECTORY.map((t) => (
                <div key={t.label} className="flex flex-col-reverse">
                  <dt className="mt-1 text-sm text-brand-100">{t.label}</dt>
                  <dd className="display text-4xl text-star-400">{t.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {active && aff ? (
        <section className="card space-y-2 border-emerald-300" aria-labelledby="situacao">
          <h2 id="situacao" className="text-xl font-semibold">
            Você é Membro Apoiador da Comunidade Centauri
          </h2>
          <p className="text-sm text-slate-700">
            Vinculação confirmada. A equipe confere a assinatura de novo por volta de {fmtDate(aff.reviewDueAt)}.
            Mantenha a assinatura ativa no Instagram para continuar com os benefícios.
          </p>
          <History items={status?.history ?? []} />
        </section>
      ) : null}

      {/* Por que apoiar */}
      <section aria-labelledby="por-que" className="grid items-center gap-10 lg:grid-cols-2">
        <figure className="overflow-hidden rounded-2xl shadow-lg ring-1 ring-black/5">
          <Image
            src="/landing/seu-universo.webp"
            alt="Telescópio sob a Via Láctea com a frase: Seu universo é maior quando você estuda astronomia. Clube de Astronomia Centauri."
            width={1600}
            height={901}
            sizes="(min-width: 1024px) 560px, 100vw"
            className="h-auto w-full"
          />
        </figure>
        <div>
          <p className="pill border-brand-700/30 bg-brand-50 text-brand-700">Por que assinar</p>
          <h2 id="por-que" className="display mt-4 text-4xl text-brand-900 sm:text-5xl">
            Seu apoio vira <span className="text-star-500">ciência</span>
          </h2>
          <ul className="mt-6 space-y-5">
            {REASONS.map((r) => (
              <li key={r.title} className="flex gap-4">
                <span className="icon-tile shrink-0 text-star-500">
                  <Icon name={r.icon} />
                </span>
                <div>
                  <h3 className="font-semibold text-brand-800">{r.title}</h3>
                  <p className="mt-1 text-sm text-slate-700">{r.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* O que você desbloqueia */}
      <section aria-labelledby="beneficios" className="full-bleed relative isolate overflow-hidden text-white">
        <Image
          src="/landing/observatorio.webp"
          alt=""
          fill
          sizes="100vw"
          className="-z-20 object-cover object-[30%_60%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-gradient-to-b from-space-950/85 via-space-950/50 to-brand-900/90"
        />
        <div className="mx-auto max-w-6xl px-4 py-20">
          <div className="text-center">
            <h2 id="beneficios" className="display text-4xl sm:text-5xl">
              Tudo o que a assinatura libera
            </h2>
            <p className="mt-3 text-brand-100">Uma assinatura, a plataforma inteira aberta para você.</p>
          </div>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {UNLOCKS.map((u) => (
              <li key={u.title} className="rounded-xl border border-white/15 bg-space-950/70 p-5 backdrop-blur-sm">
                <span className="icon-tile">
                  <Icon name={u.icon} />
                </span>
                <h3 className="mt-4 font-semibold">{u.title}</h3>
                <p className="mt-1 text-sm text-brand-100">{u.text}</p>
              </li>
            ))}
          </ul>
          {!active && instagramUrl ? (
            <p className="mt-10 text-center">
              <a href={instagramUrl} className={ctaPrimary} target="_blank" rel="noopener noreferrer">
                Assinar no Instagram
                <span className="sr-only">(abre em nova aba)</span>
                <Icon name="arrow" className="h-4 w-4" />
              </a>
            </p>
          ) : null}
        </div>
      </section>

      {/* Comparação */}
      <section aria-labelledby="comparar">
        <div className="text-center">
          <p className="pill border-brand-700/30 bg-brand-50 text-brand-700">Compare</p>
          <h2 id="comparar" className="display mt-4 text-4xl text-brand-900 sm:text-5xl">
            Conta gratuita <span className="text-star-500">x</span> Membro Apoiador
          </h2>
        </div>
        <div className="mx-auto mt-8 max-w-3xl overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">O que cada tipo de conta inclui</caption>
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th scope="col" className="p-4 font-semibold text-slate-700">
                  Recurso
                </th>
                <th scope="col" className="p-4 font-semibold text-slate-700">
                  Gratuita
                </th>
                <th scope="col" className="bg-star-400/15 p-4 font-semibold text-brand-900">
                  Membro Apoiador
                </th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((c) => (
                <tr key={c.item} className="border-b border-slate-100 last:border-0">
                  <th scope="row" className="p-4 font-medium text-slate-800">
                    {c.item}
                  </th>
                  <td className="p-4 text-slate-600">
                    <Cell value={c.free} />
                  </td>
                  <td className="bg-star-400/10 p-4 font-medium text-brand-900">
                    <Cell value={c.supporter} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Para quem é */}
      <section aria-labelledby="para-quem" className="grid items-center gap-10 lg:grid-cols-2">
        <div className="lg:order-2">
          <figure className="overflow-hidden rounded-2xl shadow-lg ring-1 ring-black/5">
            <Image
              src="/landing/telescopios.webp"
              alt="Dois telescópios iluminados por luz vermelha ao entardecer, prontos para uma noite de observação."
              width={1600}
              height={1066}
              sizes="(min-width: 1024px) 560px, 100vw"
              className="h-auto w-full"
            />
          </figure>
        </div>
        <div className="lg:order-1">
          <p className="pill border-brand-700/30 bg-brand-50 text-brand-700">
            <Icon name="telescope" className="h-4 w-4" />
            Para quem é
          </p>
          <h2 id="para-quem" className="display mt-4 text-4xl text-brand-900 sm:text-5xl">
            Feita para quem <span className="text-star-500">olha para cima</span>
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {AUDIENCES.map((a) => (
              <li key={a.title} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <span className="icon-tile h-9 w-9 text-star-500">
                  <Icon name={a.icon} className="h-5 w-5" />
                </span>
                <h3 className="mt-3 font-semibold text-brand-800">{a.title}</h3>
                <p className="mt-1 text-sm text-slate-700">{a.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Como funciona */}
      <section aria-labelledby="como">
        <div className="text-center">
          <p className="pill border-brand-700/30 bg-brand-50 text-brand-700">
            <Icon name="sparkles" className="h-4 w-4" />
            Simples assim
          </p>
          <h2 id="como" className="display mt-4 text-4xl text-brand-900 sm:text-5xl">
            Como se tornar <span className="text-star-500">Membro Apoiador</span>
          </h2>
        </div>
        <ol className="mt-8 grid gap-6 md:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <span
                aria-hidden="true"
                className="display flex h-10 w-10 items-center justify-center rounded-full bg-star-400 text-2xl text-brand-900"
              >
                {i + 1}
              </span>
              <h3 className="mt-3 font-semibold text-brand-800">{s.title}</h3>
              <p className="mt-1 text-sm text-slate-700">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Confiança */}
      <section aria-labelledby="confianca" className="rounded-2xl bg-brand-50 p-6 sm:p-10">
        <h2 id="confianca" className="display text-center text-3xl text-brand-900 sm:text-4xl">
          Assine com tranquilidade
        </h2>
        <ul className="mt-6 grid gap-6 md:grid-cols-3">
          {TRUST.map((t) => (
            <li key={t.title} className="flex gap-3">
              <span aria-hidden="true" className="mt-0.5 text-lg font-bold text-brand-700">
                ✓
              </span>
              <div>
                <h3 className="font-semibold text-brand-800">{t.title}</h3>
                <p className="mt-1 text-sm text-slate-700">{t.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {faqs.length > 0 ? (
        <section className="mx-auto max-w-3xl space-y-3" aria-labelledby="perguntas">
          <h2 id="perguntas" className="display text-center text-3xl text-brand-900 sm:text-4xl">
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

      {/* CTA final: assinar e ativar o acesso */}
      {active ? null : (
        <section
          id="assinar"
          aria-labelledby="cta-titulo"
          className="starfield scroll-mt-24 rounded-2xl px-6 py-14 text-white sm:px-10"
        >
          <div className="mx-auto max-w-3xl text-center">
            <h2 id="cta-titulo" className="display text-4xl sm:text-6xl">
              Pronto para fazer parte da <span className="text-star-400">Tripulação</span>?
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-lg text-brand-100">
              Assine o Clube no Instagram e libere hoje mesmo tudo o que a Comunidade Centauri tem a oferecer.
            </p>
            {priceNote ? <p className="mt-3 text-lg font-semibold text-star-400">{priceNote}</p> : null}
            {plan && plan.benefits.length > 0 ? (
              <ul className="mx-auto mt-6 grid max-w-xl gap-2 text-left text-sm sm:grid-cols-2">
                {plan.benefits.map((b) => (
                  <li key={b} className="flex gap-2">
                    <span aria-hidden="true" className="text-star-400">
                      ★
                    </span>
                    {b}
                  </li>
                ))}
              </ul>
            ) : null}
            {instagramUrl ? (
              <a
                href={instagramUrl}
                className={`${ctaPrimary} mt-8 px-8 py-4 text-lg`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Assinar no Instagram
                <span className="sr-only">(abre em nova aba)</span>
                <Icon name="arrow" className="h-5 w-5" />
              </a>
            ) : null}
            <p className="mt-3 text-sm text-brand-100">
              Pagamento só pelo Instagram. Gerencie ou cancele por lá quando quiser.
            </p>
          </div>

          <div className="mx-auto mt-12 max-w-2xl rounded-2xl bg-white p-6 text-slate-900 shadow-lg">
            <ActivationBlock
              loggedIn={Boolean(actor.userId)}
              req={req}
              aff={aff}
              savedHandle={savedHandle}
              instagramUrl={instagramUrl}
            />
          </div>
        </section>
      )}

      <p className="text-center text-sm text-slate-700">
        Quer ver tudo lado a lado?{" "}
        <Link href="/planos" className="link">
          Compare os planos
        </Link>
        .
      </p>
    </div>
  );
}

type Status = NonNullable<Awaited<ReturnType<typeof mySupporterStatus>>>;

/** Ativação do acesso (vinculação do @), conforme a situação de quem visita. */
function ActivationBlock({
  loggedIn,
  req,
  aff,
  savedHandle,
  instagramUrl,
}: {
  loggedIn: boolean;
  req: Status["request"] | undefined;
  aff: Status["affiliation"] | undefined;
  savedHandle: string | null;
  instagramUrl: string | null;
}) {
  if (aff?.status === "suspended") {
    return (
      <section className="space-y-2" aria-labelledby="situacao">
        <h3 id="situacao" className="text-xl font-semibold">
          Seu acesso de apoiador está suspenso
        </h3>
        {aff.suspensionReason ? <p className="text-sm">Motivo: {aff.suspensionReason}</p> : null}
        <p className="text-sm">
          Se acha que é um engano,{" "}
          <Link href="/suporte/novo" className="link">
            fale com a equipe
          </Link>
          .
        </p>
      </section>
    );
  }
  if (req?.status === "pending") {
    return (
      <section className="space-y-3" aria-labelledby="situacao">
        <h3 id="situacao" className="text-xl font-semibold">
          Pedido em análise
        </h3>
        <p className="text-sm">
          Para confirmar que o @<strong>{req.instagramUsername}</strong> é seu, mande esta mensagem direta (DM) ao
          perfil do Clube no Instagram, a partir dessa conta:
        </p>
        <p className="w-fit rounded bg-brand-50 px-3 py-2 font-mono text-2xl font-bold tracking-widest">
          {req.verificationCode}
        </p>
        <p className="text-sm text-slate-700">
          A equipe confere a assinatura e a mensagem e libera o seu acesso. Você recebe um aviso aqui na plataforma.
        </p>
        {instagramUrl ? (
          <a href={instagramUrl} className="btn-secondary w-fit" target="_blank" rel="noopener noreferrer">
            Abrir o perfil do Clube no Instagram
          </a>
        ) : null}
        <InlineAction action={cancelSupporterRequestAction} fields={{}} label="Cancelar pedido" />
      </section>
    );
  }
  return (
    <section className="space-y-4" aria-labelledby="ja-assino">
      <h3 id="ja-assino" className="text-xl font-semibold">
        Já assinou? Ative o seu acesso
      </h3>
      <p className="text-sm text-slate-700">
        {loggedIn
          ? "Informe o @ que assinou o Clube e mande por mensagem direta o código que aparecer. A equipe confere e libera o seu acesso."
          : "Crie sua conta gratuita e informe o @ que assinou o Clube. Se já tem conta, entre e peça a vinculação aqui."}{" "}
        Ser assinante no Instagram não libera o acesso sozinho: a equipe sempre confere antes.
      </p>
      {req?.status === "rejected" ? (
        <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm">
          Não conseguimos confirmar o seu último pedido
          {req.reviewNote ? `: ${req.reviewNote}` : "."} Você pode pedir de novo.
        </p>
      ) : null}
      {loggedIn ? (
        <ActionForm action={requestSupporterLinkAction} submitLabel="Pedir vinculação">
          <Field
            name="instagramUsername"
            label="Seu @ do Instagram"
            required
            maxLength={60}
            defaultValue={savedHandle ?? ""}
            hint="O mesmo perfil que assinou o Clube. Ex.: @seunome"
          />
        </ActionForm>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Link href="/apoiador/entrar" className="btn-primary">
            Já assinei: criar minha conta
          </Link>
          <Link href="/entrar?next=/apoiador" className="btn-secondary">
            Já tenho conta
          </Link>
        </div>
      )}
      <p className="text-xs text-slate-600">Nunca pedimos sua senha do Instagram nem códigos de acesso.</p>
    </section>
  );
}

function Cell({ value }: { value: string | boolean }) {
  if (value === true)
    return (
      <span className="font-bold text-brand-700">
        <span aria-hidden="true">✓</span>
        <span className="sr-only">Incluído</span>
      </span>
    );
  if (value === false)
    return (
      <span className="text-slate-400">
        <span aria-hidden="true">—</span>
        <span className="sr-only">Não incluído</span>
      </span>
    );
  return <>{value}</>;
}

function History({ items }: { items: { event: keyof typeof HISTORY_EVENT_LABELS; occurredAt: Date }[] }) {
  if (items.length === 0) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer">Histórico da vinculação</summary>
      <ul className="mt-2 space-y-1">
        {items.map((h) => (
          <li key={`${h.event}-${h.occurredAt.toISOString()}`}>
            {HISTORY_EVENT_LABELS[h.event]} em {fmtDate(h.occurredAt)}
          </li>
        ))}
      </ul>
    </details>
  );
}
