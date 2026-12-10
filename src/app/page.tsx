import Image from "next/image";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { tryGetDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { ANONYMOUS } from "@/modules/permissions";
import { getMonth, localParts, resolveCity } from "@/modules/calendar";
import { listContent } from "@/modules/content";
import { listPublished } from "@/modules/library";

const MODULES: { title: string; text: string; href: string; icon: IconName }[] = [
  { title: "Fóruns", text: "Troque ideias, projetos e dúvidas em fóruns moderados.", href: "/forum", icon: "message" },
  {
    title: "Clubes e grupos",
    text: "Páginas de escolas, clubes científicos e grupos independentes de todo o país.",
    href: "/organizacoes",
    icon: "users",
  },
  {
    title: "Biblioteca Centauri",
    text: "Materiais didáticos, roteiros de observação e guias revisados pela equipe.",
    href: "/biblioteca",
    icon: "book",
  },
  {
    title: "Centauri Makers",
    text: "Projetos práticos de ciência, tecnologia e construção, passo a passo.",
    href: "/makers",
    icon: "wrench",
  },
  {
    title: "Calendário astronômico",
    text: "Eventos do céu calculados para a sua cidade, com o céu de hoje.",
    href: "/calendario",
    icon: "calendar",
  },
  {
    title: "Blog e CentauriCast",
    text: "Artigos e episódios do podcast do Clube Centauri.",
    href: "/podcast",
    icon: "radio",
  },
  {
    title: "Cursos e eventos",
    text: "Formações, oficinas e palestras com certificado validável.",
    href: "/cursos",
    icon: "cap",
  },
  {
    title: "Assistente de clubes",
    text: "Responda algumas perguntas e receba um plano para criar o seu clube.",
    href: "/assistente",
    icon: "compass",
  },
  {
    title: "Selo Centauri",
    text: "Reconhecimento para escolas com clubes científicos de qualidade.",
    href: "/selo",
    icon: "award",
  },
  {
    title: "Filiação",
    text: "Individual, para escolas e para grupos: mais acesso e apoio ao Clube.",
    href: "/filiacao",
    icon: "heart",
  },
];

/** Trajetória do Clube de Astronomia Centauri (dados do próprio Clube, não da plataforma). */
const TRAJECTORY = [
  { value: "Desde 2015", label: "divulgando astronomia" },
  { value: "40+", label: "escolas visitadas" },
  { value: "50 mil+", label: "seguidores no Instagram" },
];

const VALUES: { title: string; text: string; icon: IconName }[] = [
  {
    title: "Conta gratuita",
    text: "Fóruns, páginas de clubes, Biblioteca, Makers e cursos abertos a quem criar uma conta. Calendário e ISS ficam abertos a todos.",
    icon: "sparkles",
  },
  {
    title: "Rede de clubes",
    text: "Escolas, professores e grupos independentes aprendendo uns com os outros, em vez de começar do zero.",
    icon: "users",
  },
  {
    title: "Filiação que sustenta",
    text: "Quem se filia ganha materiais exclusivos e fóruns privados e mantém o projeto vivo para todos.",
    icon: "heart",
  },
];

const fmtDay = (d: Date, tz: string) => d.toLocaleDateString("pt-BR", { timeZone: tz, day: "numeric", month: "short" });

export default async function HomePage() {
  // Sem banco configurado, a página abre só com o conteúdo calculado (céu) e fixo.
  const db = tryGetDb();
  const actor = await getCurrentActor().catch(() => ANONYMOUS);
  // Quem não entrou vê só o céu (D-035): materiais, blog e podcast exigem conta.
  const fromDb = <T,>(load: (d: NonNullable<typeof db>) => Promise<T[]>): Promise<T[]> =>
    db && actor.userId ? load(db).catch(() => []) : Promise.resolve([]);
  const city = resolveCity({});
  const now = new Date();
  const { year, month } = localParts(now, city.timeZone);
  const [materials, episodes, posts, thisMonth, nextMonth] = await Promise.all([
    fromDb((d) => listPublished(d, { limit: 3 })),
    fromDb((d) => listContent(d, "podcast", { limit: 3 })),
    fromDb((d) => listContent(d, "blog", { limit: 3 })),
    getMonth(db, year, month, city),
    getMonth(db, month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1, city),
  ]);
  const upcoming = [...thisMonth, ...nextMonth].filter((e) => e.time >= now).slice(0, 5);

  return (
    <div className="space-y-16">
      <section aria-labelledby="titulo" className="full-bleed starfield -mt-8 text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center px-4 pb-16 pt-14 text-center sm:pt-20">
          <Image
            src="/logo-centauri.png"
            alt="Logo do Clube de Astronomia Centauri"
            width={112}
            height={112}
            className="h-20 w-20 sm:h-24 sm:w-24"
            priority
          />
          <p className="pill mt-6">
            <Icon name="telescope" className="h-4 w-4" />
            Rede nacional de astronomia e ciência
          </p>
          <h1 id="titulo" className="display mt-5 text-5xl sm:text-7xl">
            <span className="block text-star-400">Comunidade Centauri</span>
            <span className="mt-1 block">Conectado com o cosmos</span>
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-brand-100">
            A Comunidade Centauri é o ponto de encontro da astronomia brasileira. Conecte-se a clubes de astronomia,
            observadores, grupos de estudos, equipes olímpicas e entusiastas de todo o país.
          </p>
          {actor.userId ? (
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/forum"
                className="inline-flex items-center justify-center gap-2 rounded-md bg-star-400 px-6 py-3 font-semibold text-brand-900 hover:bg-star-500"
              >
                Ir para os fóruns
                <Icon name="arrow" className="h-4 w-4" />
              </Link>
              <Link
                href="/organizacoes/minhas"
                className="rounded-md border border-white/60 px-6 py-3 text-center font-semibold hover:bg-white/10"
              >
                Minhas organizações
              </Link>
            </div>
          ) : (
            <>
              <p className="mt-4 text-sm font-medium text-star-400">Criar conta é gratuito</p>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <Link
                  href="/cadastrar"
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-star-400 px-6 py-3 font-semibold text-brand-900 hover:bg-star-500"
                >
                  Criar conta
                  <Icon name="arrow" className="h-4 w-4" />
                </Link>
                <Link
                  href="/entrar"
                  className="rounded-md border border-white/60 px-6 py-3 text-center font-semibold hover:bg-white/10"
                >
                  Já tenho conta
                </Link>
              </div>
            </>
          )}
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

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card space-y-3" aria-labelledby="ceu">
          <div className="flex items-center gap-3">
            <span className="icon-tile text-star-500">
              <Icon name="calendar" />
            </span>
            <h2 id="ceu" className="text-lg font-semibold">
              Próximos eventos no céu
            </h2>
          </div>
          <ul className="space-y-2 text-sm">
            {upcoming.map((e) => (
              <li key={e.id}>
                <strong>{fmtDay(e.time, city.timeZone)}</strong> · {e.title}
              </li>
            ))}
          </ul>
          <Link href="/calendario" className="link text-sm">
            Ver calendário completo
          </Link>
        </section>
        <section className="card space-y-3" aria-labelledby="materiais">
          <div className="flex items-center gap-3">
            <span className="icon-tile text-star-500">
              <Icon name="book" />
            </span>
            <h2 id="materiais" className="text-lg font-semibold">
              Na Biblioteca
            </h2>
          </div>
          {!actor.userId ? (
            <p className="text-sm text-slate-700">Entre na sua conta para ver os materiais da Biblioteca.</p>
          ) : materials.length === 0 ? (
            <p className="text-sm text-slate-700">Os primeiros materiais estão sendo preparados.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {materials.map((m) => (
                <li key={m.id}>
                  <Link href={`/biblioteca/${m.slug}`} className="link">
                    {m.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/biblioteca" className="link text-sm">
            Ver a Biblioteca
          </Link>
        </section>
        <section className="card space-y-3" aria-labelledby="cast">
          <div className="flex items-center gap-3">
            <span className="icon-tile text-star-500">
              <Icon name="radio" />
            </span>
            <h2 id="cast" className="text-lg font-semibold">
              Do Clube Centauri
            </h2>
          </div>
          {!actor.userId ? (
            <p className="text-sm text-slate-700">Entre na sua conta para ver os episódios e artigos.</p>
          ) : episodes.length + posts.length === 0 ? (
            <p className="text-sm text-slate-700">Episódios e artigos aparecem aqui após a primeira importação.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {[...episodes.slice(0, 2), ...posts.slice(0, 2)].map((c) => (
                <li key={c.id}>
                  <Link href={c.source === "podcast" ? "/podcast" : "/blog"} className="link">
                    {c.title}
                  </Link>{" "}
                  <span className="text-slate-600">({c.source === "podcast" ? "CentauriCast" : "blog"})</span>
                </li>
              ))}
            </ul>
          )}
          <p className="flex gap-4 text-sm">
            <Link href="/podcast" className="link">
              CentauriCast
            </Link>
            <Link href="/blog" className="link">
              Blog
            </Link>
          </p>
        </section>
      </div>

      <section aria-labelledby="modulos" className="full-bleed starfield text-white">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <div className="text-center">
            <h2 id="modulos" className="display text-4xl sm:text-5xl">
              Um ecossistema completo
            </h2>
            <p className="mt-3 text-brand-100">Tudo o que o seu clube precisa para crescer, aprender e inspirar.</p>
          </div>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {MODULES.map((m) => (
              <li
                key={m.title}
                className="lift relative rounded-xl border border-white/10 bg-white/5 p-5 hover:border-star-400/60 hover:bg-white/10"
              >
                <span className="icon-tile">
                  <Icon name={m.icon} />
                </span>
                <h3 className="mt-4 font-semibold">
                  <Link href={m.href} className="after:absolute after:inset-0 after:rounded-xl">
                    {m.title}
                  </Link>
                </h3>
                <p className="mt-1 text-sm text-brand-100">{m.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="valores" className="text-center">
        <p className="pill border-brand-700/30 bg-brand-50 text-brand-700">Como funciona</p>
        <h2 id="valores" className="display mt-4 text-4xl text-brand-900 sm:text-5xl">
          Astronomia para <span className="text-star-500">todos</span>
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-slate-700">
          A Comunidade nasceu para tirar as barreiras de quem quer começar um clube científico. A filiação é o que paga
          a conta e mantém tudo funcionando.
        </p>
        <ul className="mt-8 grid gap-4 text-left sm:grid-cols-3">
          {VALUES.map((v) => (
            <li key={v.title} className="card">
              <span className="icon-tile text-star-500">
                <Icon name={v.icon} />
              </span>
              <h3 className="mt-4 font-semibold text-brand-800">{v.title}</h3>
              <p className="mt-1 text-sm text-slate-700">{v.text}</p>
            </li>
          ))}
        </ul>
        <p className="mt-6">
          <Link href="/filiacao" className="link">
            Conheça os planos de filiação
          </Link>
        </p>
      </section>

      <section className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
        <h2 className="font-semibold">Fase de testes</h2>
        <p className="mt-1 text-sm">
          Nesta fase o cadastro está aberto apenas para maiores de 18 anos. As regras para estudantes menores de idade
          estão em análise e serão publicadas antes da abertura para escolas.
        </p>
      </section>

      {actor.userId ? null : (
        <section aria-labelledby="convite" className="starfield rounded-2xl px-6 py-14 text-center text-white">
          <h2 id="convite" className="display text-4xl sm:text-5xl">
            Pronto para explorar o cosmos?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-brand-100">
            Crie a sua conta e traga o seu clube, a sua escola ou o seu grupo de estudos para a rede.
          </p>
          <Link
            href="/cadastrar"
            className="mt-8 inline-flex items-center justify-center gap-2 rounded-md bg-star-400 px-6 py-3 font-semibold text-brand-900 hover:bg-star-500"
          >
            Criar conta
            <Icon name="arrow" className="h-4 w-4" />
          </Link>
          <p className="mt-4 text-sm text-brand-100">
            Já tem conta?{" "}
            <Link href="/entrar" className="font-semibold text-star-400 underline underline-offset-2">
              Entrar
            </Link>
          </p>
        </section>
      )}
    </div>
  );
}
