import Image from "next/image";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { getMonth, localParts, resolveCity } from "@/modules/calendar";
import { listContent } from "@/modules/content";
import { listPublished } from "@/modules/library";

const MODULES: { title: string; text: string; href?: string }[] = [
  { title: "Comunidade", text: "Fóruns moderados para trocar ideias, projetos e dúvidas.", href: "/forum" },
  {
    title: "Clubes e grupos",
    text: "Páginas de escolas, clubes científicos e grupos independentes.",
    href: "/organizacoes",
  },
  { title: "Biblioteca Centauri", text: "Materiais didáticos, roteiros de observação e guias.", href: "/biblioteca" },
  { title: "Centauri Makers", text: "Projetos práticos de ciência, tecnologia e construção.", href: "/makers" },
  { title: "Calendário astronômico", text: "Eventos do céu calculados para a sua cidade.", href: "/calendario" },
  { title: "Blog e CentauriCast", text: "Artigos e episódios do Clube Centauri.", href: "/podcast" },
  {
    title: "Filiação",
    text: "Individual, para escolas e para grupos: mais acesso e apoio ao Clube.",
    href: "/filiacao",
  },
  { title: "Cursos e eventos", text: "Formações, oficinas e certificados validáveis.", href: "/cursos" },
  {
    title: "Assistente de clubes",
    text: "Responda algumas perguntas e receba um plano para criar o clube científico.",
    href: "/assistente",
  },
  { title: "Selo Centauri", text: "Reconhecimento para escolas com clubes científicos de qualidade.", href: "/selo" },
];

const fmtDay = (d: Date, tz: string) => d.toLocaleDateString("pt-BR", { timeZone: tz, day: "numeric", month: "short" });

export default async function HomePage() {
  const db = getDb();
  const actor = await getCurrentActor();
  const city = resolveCity({});
  const now = new Date();
  const { year, month } = localParts(now, city.timeZone);
  const [materials, episodes, posts, thisMonth, nextMonth] = await Promise.all([
    listPublished(db, { limit: 3 }),
    listContent(db, "podcast", { limit: 3 }),
    listContent(db, "blog", { limit: 3 }),
    getMonth(db, year, month, city),
    getMonth(db, month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1, city),
  ]);
  const upcoming = [...thisMonth, ...nextMonth].filter((e) => e.time >= now).slice(0, 5);

  return (
    <div className="space-y-12">
      <section className="flex flex-col-reverse gap-8 rounded-2xl bg-brand-700 px-6 py-12 text-white sm:px-10 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-star-400">Clube de Astronomia Centauri</p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold leading-tight sm:text-4xl">
            Uma comunidade para clubes científicos de escolas e grupos independentes
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-brand-100">
            Conecte professores, estudantes e grupos de estudo, encontre materiais e receba apoio para criar e manter o
            seu clube.
          </p>
          <div className={`mt-8 flex flex-col gap-3 sm:flex-row ${actor.userId ? "hidden" : ""}`}>
            <Link
              href="/cadastrar"
              className="rounded-md bg-star-400 px-5 py-3 text-center font-semibold text-brand-900 hover:bg-star-500"
            >
              Criar conta
            </Link>
            <Link
              href="/entrar"
              className="rounded-md border border-white/60 px-5 py-3 text-center font-semibold hover:bg-brand-800"
            >
              Já tenho conta
            </Link>
          </div>
        </div>
        <Image
          src="/logo-centauri.png"
          alt="Logo do Clube de Astronomia Centauri"
          width={192}
          height={192}
          className="h-28 w-28 self-start md:h-48 md:w-48 md:self-auto"
          priority
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card space-y-3" aria-labelledby="ceu">
          <h2 id="ceu" className="text-lg font-semibold">
            Próximos eventos no céu
          </h2>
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
          <h2 id="materiais" className="text-lg font-semibold">
            Na Biblioteca
          </h2>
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
          <h2 id="cast" className="text-lg font-semibold">
            Do Clube Centauri
          </h2>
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

      <section aria-labelledby="modulos">
        <h2 id="modulos" className="text-2xl font-bold">
          Na plataforma
        </h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((m) => (
            <li key={m.title} className="card">
              <h3 className="font-semibold text-brand-800">
                {m.href ? (
                  <Link href={m.href} className="hover:underline">
                    {m.title}
                  </Link>
                ) : (
                  m.title
                )}
              </h3>
              <p className="mt-1 text-sm text-slate-700">{m.text}</p>
              {m.href ? null : (
                <p className="mt-3 inline-block rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                  Em breve
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
        <h2 className="font-semibold">Fase de testes</h2>
        <p className="mt-1 text-sm">
          Nesta fase o cadastro está aberto apenas para maiores de 18 anos. As regras para estudantes menores de idade
          estão em análise e serão publicadas antes da abertura para escolas.
        </p>
      </section>
    </div>
  );
}
