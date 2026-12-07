import Image from "next/image";
import Link from "next/link";

const MODULES = [
  { title: "Comunidade", text: "Fóruns moderados para trocar ideias, projetos e dúvidas." },
  { title: "Clubes e grupos", text: "Páginas de escolas, clubes científicos e grupos independentes." },
  { title: "Biblioteca Centauri", text: "Materiais didáticos, roteiros de observação e guias." },
  { title: "Centauri Makers", text: "Projetos práticos de ciência, tecnologia e construção." },
  { title: "Calendário astronômico", text: "Eventos do céu calculados para o seu município." },
  { title: "Cursos e eventos", text: "Formações, oficinas e certificados." },
];

export default function HomePage() {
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
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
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

      <section aria-labelledby="modulos">
        <h2 id="modulos" className="text-2xl font-bold">
          O que vem por aí
        </h2>
        <p className="mt-1 text-slate-700">A plataforma está em construção. Os módulos abaixo chegam por etapas.</p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((m) => (
            <li key={m.title} className="card">
              <h3 className="font-semibold text-brand-800">{m.title}</h3>
              <p className="mt-1 text-sm text-slate-700">{m.text}</p>
              <p className="mt-3 inline-block rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                Em breve
              </p>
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
