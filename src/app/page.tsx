import Image from "next/image";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { tryGetDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { ANONYMOUS, can } from "@/modules/permissions";
import { entriesForAudience, getMonth, localParts, resolveCity } from "@/modules/calendar";
import { listContent } from "@/modules/content";
import { listPublished } from "@/modules/library";

const MODULES: { title: string; text: string; href: string; icon: IconName; featured?: boolean }[] = [
  {
    title: "Crie seu clube de astronomia",
    text: "Responda algumas perguntas e receba um plano completo para criar o seu clube.",
    href: "/assistente",
    icon: "rocket",
    featured: true,
  },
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
    title: "Selo Centauri",
    text: "Reconhecimento para escolas com clubes científicos de qualidade.",
    href: "/selo",
    icon: "award",
  },
  {
    title: "Membro Apoiador",
    text: "Assinatura pelo Instagram que libera a maior parte da plataforma e mantém o Clube.",
    href: "/apoiador",
    icon: "heart",
  },
];

/** Passos do "Crie seu clube de astronomia" (assistente de criação de clubes, D-025). */
const CLUB_STEPS = [
  {
    title: "Conte sobre o seu grupo",
    text: "Quem participa, que recursos vocês têm e o que querem alcançar. Leva poucos minutos.",
  },
  {
    title: "Receba o seu plano",
    text: "Diagnóstico, atividades, materiais da Biblioteca, projetos e um cronograma para os primeiros meses.",
  },
  {
    title: "Tire o clube do papel",
    text: "Baixe o plano em PDF, apresente na escola e traga o clube para a rede da Comunidade Centauri.",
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
    title: "Área pública e conta gratuita",
    text: "Calendário, ISS, notícias, organizações, cursos e o catálogo da Biblioteca ficam abertos. A conta gratuita libera fóruns e Makers.",
    icon: "sparkles",
  },
  {
    title: "Rede de clubes",
    text: "Escolas, professores e grupos independentes aprendendo uns com os outros, em vez de começar do zero.",
    icon: "users",
  },
  {
    title: "Membro Apoiador",
    text: "Quem assina pelo Instagram acessa os conteúdos exclusivos e mantém a divulgação científica do Clube.",
    icon: "heart",
  },
];

const PRACTICE: { label: string; href: string; icon: IconName }[] = [
  { label: "Calendário", href: "/calendario", icon: "calendar" },
  { label: "Makers", href: "/makers", icon: "wrench" },
  { label: "Crie seu clube", href: "/assistente", icon: "rocket" },
];

const PROJECTS: {
  title: string;
  text: string;
  href: string;
  cta: string;
  image: string;
  alt: string;
  position: string;
}[] = [
  {
    title: "De volta à Lua",
    text: "A humanidade está voltando à Lua. Acompanhe as missões e transforme a nova corrida lunar em atividades para o seu clube.",
    href: "/calendario",
    cta: "Ver o calendário do céu",
    image: "/landing/de-volta-a-lua.webp",
    alt: "Astronauta do programa Apollo em pé na superfície da Lua, com o céu negro ao fundo.",
    position: "object-[50%_30%]",
  },
  {
    title: "Foguetes de garrafa PET",
    text: "Construa e lance foguetes de garrafa PET com água e ar comprimido: física, engenharia e trabalho em equipe na prática.",
    href: "/makers",
    cta: "Ver no Centauri Makers",
    image: "/landing/foguete-garrafa-pet.webp",
    alt: "Foguete vermelho e branco feito de garrafa PET subindo acima das nuvens.",
    position: "object-center",
  },
  {
    title: "Observe the Moon",
    text: "Participe da Noite Internacional de Observação da Lua e explore crateras e mares lunares com o seu clube.",
    href: "/calendario",
    cta: "Planejar a observação",
    image: "/landing/observe-the-moon.webp",
    alt: "Superfície da Lua vista ao telescópio, com o Mar da Tranquilidade e o Mar da Serenidade e muitas crateras.",
    position: "object-center",
  },
];

const fmtDay = (d: Date, tz: string) => d.toLocaleDateString("pt-BR", { timeZone: tz, day: "numeric", month: "short" });

export default async function HomePage() {
  // Sem banco configurado, a página abre só com o conteúdo calculado (céu) e fixo.
  const db = tryGetDb();
  const actor = await getCurrentActor().catch(() => ANONYMOUS);
  // Área pública (D-040): visitantes veem o catálogo da Biblioteca e o blog; o podcast exige conta.
  const fromDb = <T,>(load: (d: NonNullable<typeof db>) => Promise<T[]>, open = true): Promise<T[]> =>
    db && (open || actor.userId) ? load(db).catch(() => []) : Promise.resolve([]);
  const supporter = Boolean(actor.userId && actor.entitlements.supporter);
  const city = resolveCity({});
  const now = new Date();
  const { year, month } = localParts(now, city.timeZone);
  const [materials, episodes, posts, thisMonth, nextMonth] = await Promise.all([
    fromDb((d) => listPublished(d, { limit: 3 })),
    fromDb((d) => listContent(d, "podcast", { limit: 3 }), false),
    fromDb((d) => listContent(d, "blog", { limit: 3 })),
    getMonth(db, year, month, city),
    getMonth(db, month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1, city),
  ]);
  const upcoming = entriesForAudience([...thisMonth, ...nextMonth], can(actor, "supporter.area.view"))
    .filter((e) => e.time >= now)
    .slice(0, 5);

  return (
    <div className="space-y-16">
      <section aria-labelledby="titulo" className="full-bleed starfield -mt-8 text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center px-4 pb-16 pt-14 text-center sm:pt-20">
          <Image
            src="/logo-centauri-brilho.png"
            alt="Logo do Clube de Astronomia Centauri"
            width={192}
            height={192}
            className="-my-10 h-40 w-40 sm:-my-12 sm:h-48 sm:w-48"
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
          <p className="mt-6 max-w-2xl text-xl font-medium">
            A ciência conecta pessoas. A Comunidade Centauri conecta os exploradores do cosmos.
          </p>
          <p className="mt-3 max-w-2xl text-lg text-brand-100">
            Uma rede de estudantes, professores, astrônomos amadores, clubes de astronomia, pesquisadores e entusiastas
            da ciência de todo o país.
          </p>
          {actor.userId ? (
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              {supporter ? (
                <Link
                  href="/painel"
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-star-400 px-6 py-3 font-semibold text-brand-900 hover:bg-star-500"
                >
                  Área do apoiador
                  <Icon name="arrow" className="h-4 w-4" />
                </Link>
              ) : (
                <Link
                  href="/apoiador"
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-star-400 px-6 py-3 font-semibold text-brand-900 hover:bg-star-500"
                >
                  Torne-se Membro Apoiador
                  <Icon name="arrow" className="h-4 w-4" />
                </Link>
              )}
              <Link
                href="/forum"
                className="rounded-md border border-white/60 px-6 py-3 text-center font-semibold hover:bg-white/10"
              >
                Ir para os fóruns
              </Link>
            </div>
          ) : (
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/cadastrar"
                className="inline-flex items-center justify-center gap-2 rounded-md bg-star-400 px-6 py-3 font-semibold text-brand-900 hover:bg-star-500"
              >
                Crie sua conta gratuita
                <Icon name="arrow" className="h-4 w-4" />
              </Link>
              <Link
                href="/apoiador"
                className="rounded-md border border-star-400 px-6 py-3 text-center font-semibold text-star-400 hover:bg-white/10"
              >
                Torne-se Membro Apoiador
              </Link>
              <Link
                href="/sobre"
                className="rounded-md border border-white/60 px-6 py-3 text-center font-semibold hover:bg-white/10"
              >
                Conheça a Comunidade
              </Link>
            </div>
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

      <section
        aria-labelledby="crie-seu-clube"
        className="starfield overflow-hidden rounded-3xl px-6 py-12 text-white shadow-xl sm:px-12 sm:py-16"
      >
        <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="pill">
              <Icon name="rocket" className="h-4 w-4" />
              Gratuito para quem tem conta
            </p>
            <h2 id="crie-seu-clube" className="display mt-5 text-4xl sm:text-6xl">
              Crie seu clube <span className="block text-star-400">de astronomia</span>
            </h2>
            <p className="mt-5 max-w-xl text-lg text-brand-100">
              Quer começar um clube na sua escola, no seu bairro ou com os amigos? Conte como é o seu grupo e receba um
              plano feito para a sua realidade: atividades, materiais, projetos, cronograma e os primeiros passos.
            </p>
            <Link
              href="/assistente"
              className="mt-8 inline-flex items-center justify-center gap-2 rounded-md bg-star-400 px-6 py-3 font-semibold text-brand-900 hover:bg-star-500"
            >
              Comece o seu clube agora
              <Icon name="arrow" className="h-4 w-4" />
            </Link>
          </div>
          <ol className="space-y-4">
            {CLUB_STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-4 rounded-2xl border border-white/15 bg-white/5 p-5">
                <span className="display flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-star-400 text-2xl text-brand-900">
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-semibold">{step.title}</h3>
                  <p className="mt-1 text-sm text-brand-100">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="onze-anos">
        <h2 id="onze-anos" className="sr-only">
          11 anos de Centauri
        </h2>
        <figure className="overflow-hidden rounded-3xl shadow-xl ring-1 ring-black/5">
          <Image
            src="/landing/onze-anos-de-centauri.webp"
            alt="Arte comemorativa 11 anos de Centauri: colagem de fotos circulares da equipe, de professores, estudantes e parceiros em eventos, olimpíadas, observações e gravações do podcast, sobre uma nebulosa, com a frase: Assim como cada estrela no céu, somos gratos a todos que iluminam a nossa história!"
            width={1904}
            height={1080}
            sizes="(min-width: 1152px) 1120px, 100vw"
            className="h-auto w-full"
          />
        </figure>
        <p aria-hidden="true" className="mt-4 text-center text-lg italic text-brand-800 sm:hidden">
          Assim como cada estrela no céu, somos gratos a todos que iluminam a nossa história!
        </p>
      </section>

      <section aria-labelledby="valores" className="grid items-center gap-10 lg:grid-cols-2">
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
          <p className="pill border-brand-700/30 bg-brand-50 text-brand-700">Como funciona</p>
          <h2 id="valores" className="display mt-4 text-4xl text-brand-900 sm:text-5xl">
            Astronomia para <span className="text-star-500">todos</span>
          </h2>
          <p className="mt-3 text-slate-700">
            A Comunidade nasceu para tirar as barreiras de quem quer começar um clube científico. Os Membros Apoiadores
            mantêm tudo funcionando.
          </p>
          <ul className="mt-6 space-y-4">
            {VALUES.map((v) => (
              <li key={v.title} className="flex gap-4">
                <span className="icon-tile shrink-0 text-star-500">
                  <Icon name={v.icon} />
                </span>
                <div>
                  <h3 className="font-semibold text-brand-800">{v.title}</h3>
                  <p className="mt-1 text-sm text-slate-700">{v.text}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-6">
            <Link href="/apoiador" className="link">
              Como se tornar Membro Apoiador
            </Link>
          </p>
        </div>
      </section>

      <section aria-labelledby="modulos" className="full-bleed relative isolate overflow-hidden text-white">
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
            <h2 id="modulos" className="display text-4xl sm:text-5xl">
              Um ecossistema completo
            </h2>
            <p className="mt-3 text-brand-100">Tudo o que o seu clube precisa para crescer, aprender e inspirar.</p>
          </div>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {MODULES.map((m) => (
              <li
                key={m.title}
                className={
                  m.featured
                    ? "lift relative rounded-xl bg-star-400 p-5 text-brand-900 hover:bg-star-500"
                    : "lift relative rounded-xl border border-white/15 bg-space-950/70 p-5 backdrop-blur-sm hover:border-star-400/60 hover:bg-space-950/85"
                }
              >
                <span className={m.featured ? "icon-tile bg-brand-900 text-star-400" : "icon-tile"}>
                  <Icon name={m.icon} />
                </span>
                <h3 className={m.featured ? "mt-4 font-extrabold uppercase" : "mt-4 font-semibold"}>
                  <Link href={m.href} className="after:absolute after:inset-0 after:rounded-xl">
                    {m.title}
                  </Link>
                </h3>
                <p className={m.featured ? "mt-1 text-sm font-medium" : "mt-1 text-sm text-brand-100"}>{m.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="na-pratica" className="grid items-center gap-10 lg:grid-cols-2">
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
            Na prática
          </p>
          <h2 id="na-pratica" className="display mt-4 text-4xl text-brand-900 sm:text-5xl">
            Do céu da escola <span className="text-star-500">à ocular</span>
          </h2>
          <p className="mt-3 text-slate-700">
            Planeje observações com o calendário do céu da sua cidade, monte projetos com o Centauri Makers e crie seu
            clube de astronomia com um plano feito para o seu grupo.
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {PRACTICE.map((p) => (
              <Link
                key={p.href}
                href={p.href}
                className="lift flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 font-semibold text-brand-800 shadow-sm hover:border-star-400"
              >
                <span className="icon-tile h-9 w-9 shrink-0 text-star-500">
                  <Icon name={p.icon} className="h-5 w-5" />
                </span>
                {p.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="projetos">
        <div className="text-center">
          <p className="pill border-brand-700/30 bg-brand-50 text-brand-700">
            <Icon name="sparkles" className="h-4 w-4" />
            Projetos e campanhas
          </p>
          <h2 id="projetos" className="display mt-4 text-4xl text-brand-900 sm:text-5xl">
            Leve o universo <span className="text-star-500">para a escola</span>
          </h2>
        </div>
        <ul className="mt-8 grid gap-6 md:grid-cols-3">
          {PROJECTS.map((p) => (
            <li
              key={p.title}
              className="lift relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              <div className="relative aspect-[4/3] bg-space-950">
                <Image
                  src={p.image}
                  alt={p.alt}
                  fill
                  sizes="(min-width: 768px) 360px, 100vw"
                  className={`object-cover ${p.position}`}
                />
              </div>
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-lg font-semibold text-brand-800">
                  <Link href={p.href} className="after:absolute after:inset-0 after:rounded-2xl">
                    {p.title}
                  </Link>
                </h3>
                <p className="mt-1 text-sm text-slate-700">{p.text}</p>
                <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-semibold text-brand-700">
                  {p.cta}
                  <Icon name="arrow" className="h-4 w-4" />
                </span>
              </div>
            </li>
          ))}
        </ul>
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
          {materials.length === 0 ? (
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
          {episodes.length + posts.length === 0 ? (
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

      <section aria-labelledby="parceiros" className="full-bleed starfield text-white">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <div className="text-center">
            <p className="pill">
              <Icon name="sparkles" className="h-4 w-4" />
              Vantagens
            </p>
            <h2 id="parceiros" className="display mt-4 text-4xl sm:text-5xl">
              Parceiros do Clube Centauri
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-brand-100">
              Descontos especiais para membros e seguidores do Clube Centauri. Cada parceiro tem o seu cupom.
            </p>
          </div>
          <ul className="mt-10 grid items-start gap-6 md:grid-cols-5">
            <li className="flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-white/5 md:col-span-3">
              <Image
                src="/landing/parceiro-fotonastro-cupom-centauri.webp"
                alt="FótonAstro. Cupom: CENTAURI. Duas pessoas celebram ao lado de um telescópio ao pôr do sol, com o logo do Clube de Astronomia Centauri."
                width={1400}
                height={788}
                sizes="(min-width: 768px) 640px, 100vw"
                className="h-auto w-full"
              />
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-lg font-semibold">FótonAstro</h3>
                <p className="mt-1 text-sm text-brand-100">
                  Informe o cupom <strong className="font-mono text-star-400">CENTAURI</strong> na sua compra.
                </p>
                <a
                  href="https://fotonastro.com.br/ref/136"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-2 self-start font-semibold text-star-400 underline underline-offset-2 hover:text-white"
                >
                  Acessar fotonastro.com.br
                  <span className="sr-only">(abre em nova aba)</span>
                  <Icon name="arrow" className="h-4 w-4" />
                </a>
              </div>
            </li>
            <li className="flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-white/5 md:col-span-2">
              <Image
                src="/landing/parceiro-sideral-colecoes.webp"
                alt="Sideral Coleções, meteorito.com.br: cupom especial de 5% de desconto para membros e seguidores do Clube Centauri na compra de meteoritos com cartão de identificação e autenticidade comprovada. Use o cupom CLUBECENTAURI."
                width={900}
                height={1131}
                sizes="(min-width: 768px) 420px, 100vw"
                className="h-auto w-full"
              />
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-lg font-semibold">Sideral Coleções</h3>
                <p className="mt-1 text-sm text-brand-100">
                  5% de desconto em meteoritos autênticos com o cupom{" "}
                  <strong className="font-mono text-star-400">CLUBECENTAURI</strong>.
                </p>
                <a
                  href="https://meteorito.com.br"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-2 self-start font-semibold text-star-400 underline underline-offset-2 hover:text-white"
                >
                  Acessar meteorito.com.br
                  <span className="sr-only">(abre em nova aba)</span>
                  <Icon name="arrow" className="h-4 w-4" />
                </a>
              </div>
            </li>
          </ul>
        </div>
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
            Crie sua conta gratuita e traga o seu clube, a sua escola ou o seu grupo de estudos para a rede.
          </p>
          <Link
            href="/cadastrar"
            className="mt-8 inline-flex items-center justify-center gap-2 rounded-md bg-star-400 px-6 py-3 font-semibold text-brand-900 hover:bg-star-500"
          >
            Crie sua conta gratuita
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
