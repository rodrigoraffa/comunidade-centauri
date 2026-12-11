import type { Metadata } from "next";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";

export const metadata: Metadata = {
  title: "Sobre a Comunidade",
  description:
    "A Comunidade Centauri é uma rede de pessoas interessadas em astronomia, ciência, tecnologia, educação científica e exploração espacial.",
};

const AUDIENCE = [
  "Estudantes",
  "Professores",
  "Astrônomos amadores",
  "Clubes de astronomia",
  "Pesquisadores",
  "Entusiastas da ciência",
];

const GOALS: { title: string; text: string; icon: IconName }[] = [
  {
    title: "Uma comunidade científica nacional",
    text: "Ativa e colaborativa: pessoas, clubes e escolas aprendendo e criando juntos, em vez de começar do zero.",
    icon: "users",
  },
  {
    title: "Divulgação científica sustentável",
    text: "As assinaturas e filiações mantêm e ampliam as iniciativas de divulgação científica do Clube.",
    icon: "heart",
  },
];

export default function AboutPage() {
  return (
    <div className="space-y-12">
      <section aria-labelledby="sobre-titulo" className="full-bleed starfield -mt-8 text-white">
        <div className="mx-auto max-w-4xl px-4 py-16 text-center">
          <p className="pill">
            <Icon name="telescope" className="h-4 w-4" />
            Conectado com o cosmos
          </p>
          <h1 id="sobre-titulo" className="display mt-5 text-5xl sm:text-6xl">
            Sobre a Comunidade Centauri
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-brand-100">
            A ciência conecta pessoas. A Comunidade Centauri conecta quem quer explorar o universo.
          </p>
        </div>
      </section>

      <section aria-labelledby="quem" className="grid gap-6 md:grid-cols-2">
        <div className="space-y-3">
          <h2 id="quem" className="text-2xl font-bold text-brand-900">
            O que é
          </h2>
          <p className="text-slate-700">
            A Comunidade Centauri é uma rede de pessoas interessadas em astronomia, ciência, tecnologia, educação
            científica e exploração espacial.
          </p>
          <p className="text-slate-700">
            Ela nasce da trajetória do Clube de Astronomia Centauri, fundado em 2015, e é a sua plataforma digital
            oficial: o lugar onde quem se interessa pelo céu participa, aprende, compartilha experiências e colabora em
            projetos.
          </p>
        </div>
        <div className="card space-y-3">
          <h2 className="font-semibold">Para quem</h2>
          <ul className="grid grid-cols-2 gap-2 text-sm">
            {AUDIENCE.map((a) => (
              <li key={a} className="flex items-center gap-2">
                <Icon name="sparkles" className="h-4 w-4 text-star-500" />
                {a}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="objetivos" className="space-y-4">
        <h2 id="objetivos" className="text-2xl font-bold text-brand-900">
          Dois objetivos
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {GOALS.map((g) => (
            <li key={g.title} className="card">
              <span className="icon-tile text-star-500">
                <Icon name={g.icon} />
              </span>
              <h3 className="mt-4 font-semibold text-brand-800">{g.title}</h3>
              <p className="mt-1 text-sm text-slate-700">{g.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="clube" className="card space-y-3">
        <h2 id="clube" className="text-2xl font-bold text-brand-900">
          O Clube de Astronomia Centauri
        </h2>
        <p className="text-slate-700">
          Desde 2015, o Clube leva astronomia a escolas e ao público, com observações, palestras, conteúdos no
          Instagram, o blog e o podcast CentauriCast. A Comunidade reúne essa trajetória num só lugar e abre espaço para
          clubes e grupos de todo o país.
        </p>
        <p className="flex flex-wrap gap-4 text-sm">
          <Link href="/blog" className="link">
            Notícias do Clube
          </Link>
          <Link href="/organizacoes" className="link">
            Organizações e clubes na rede
          </Link>
          <Link href="/cursos" className="link">
            Cursos e eventos
          </Link>
        </p>
      </section>

      <section aria-labelledby="participar" className="starfield rounded-2xl px-6 py-12 text-center text-white">
        <h2 id="participar" className="display text-4xl">
          Participe
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-brand-100">
          Crie sua conta gratuita para conhecer a plataforma. Como Membro Apoiador, você acessa a maior parte dos
          recursos e ajuda a manter a divulgação científica do Clube.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href="/apoiador"
            className="inline-flex items-center justify-center gap-2 rounded-md bg-star-400 px-6 py-3 font-semibold text-brand-900 hover:bg-star-500"
          >
            Torne-se Membro Apoiador
            <Icon name="arrow" className="h-4 w-4" />
          </Link>
          <Link
            href="/cadastrar"
            className="rounded-md border border-white/60 px-6 py-3 text-center font-semibold hover:bg-white/10"
          >
            Crie sua conta gratuita
          </Link>
        </div>
      </section>
    </div>
  );
}
