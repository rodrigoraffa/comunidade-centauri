import Image from "next/image";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { can } from "@/modules/permissions";
import { getSettings, groupCampaigns, imageUrl, listPublishedCampaigns, totals } from "@/modules/planetary-defense";
import { CampaignCardView, Panel, SectionTitle, Stat } from "./_components/ui";

export const dynamic = "force-dynamic";

const AREAS: { href: string; title: string; text: string; icon: IconName }[] = [
  {
    href: "/defesa-planetaria/treinamento",
    title: "Central de Treinamento",
    text: "Vídeos que explicam a defesa planetária e o passo a passo da busca por asteroides.",
    icon: "play",
  },
  {
    href: "/defesa-planetaria/estacao",
    title: "Estação de Análise",
    text: "Acesso às plataformas usadas nas campanhas, com orientações de uso.",
    icon: "radar",
  },
  {
    href: "/defesa-planetaria/biblioteca",
    title: "Biblioteca do Pesquisador",
    text: "Manuais, apresentações e materiais de astrometria por nível.",
    icon: "book",
  },
  {
    href: "/defesa-planetaria/meu-programa",
    title: "Meu Programa",
    text: "Sua trajetória: campanhas, XP, medalhas e certificados.",
    icon: "medal",
  },
];

function paragraphs(text: string) {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export default async function PlanetaryDefensePage() {
  const db = getDb();
  const now = new Date();
  const [settings, campaigns, actor] = await Promise.all([
    getSettings(db),
    listPublishedCampaigns(db, now),
    getCurrentActor(),
  ]);
  const member = can(actor, "planetary.member");
  const groups = groupCampaigns(campaigns, now);
  const t = totals(campaigns);
  const partnerLogo = imageUrl(settings.partnerLogoPath) ?? "/defesa-planetaria/iasc-logo.webp";
  const ordered = [...groups.current, ...groups.upcoming, ...groups.past];

  return (
    <div className="space-y-16">
      {/* Apresentação */}
      <section
        aria-labelledby="titulo"
        className="relative isolate overflow-hidden rounded-2xl border border-white/10 bg-space-950"
      >
        <Image
          src="/defesa-planetaria/asteroides-terra.webp"
          alt=""
          fill
          priority
          sizes="(min-width: 1152px) 1152px, 100vw"
          className="-z-10 object-cover opacity-60"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-space-950 via-space-950/85 to-space-950/20" />
        <div className="grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1.3fr_1fr]">
          <div className="space-y-5">
            <p className="pill">
              <Icon name="shield" className="h-4 w-4" /> Ciência cidadã
            </p>
            <h1 id="titulo" className="display text-5xl text-white sm:text-7xl">
              {settings.title}
            </h1>
            <p className="max-w-xl text-lg text-brand-100 sm:text-xl">{settings.heroSubtitle}</p>
            <p className="max-w-xl text-sm text-brand-200">{settings.tagline}</p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="#campanhas"
                className="inline-flex items-center gap-2 rounded-md bg-star-400 px-5 py-3 font-semibold text-brand-900 hover:bg-star-500"
              >
                Ver campanhas <Icon name="arrow" className="h-4 w-4" />
              </Link>
              <Link
                href={member ? "/defesa-planetaria/treinamento" : "#como-participar"}
                className="inline-flex items-center gap-2 rounded-md border border-white/40 px-5 py-3 font-semibold text-white hover:bg-white/10"
              >
                {member ? "Começar o treinamento" : "Como participar"}
              </Link>
            </div>
          </div>
          <div className="mx-auto w-full max-w-sm rounded-2xl bg-white/95 p-4 shadow-2xl shadow-black/40">
            <Image
              src="/defesa-planetaria/campanha-logo.webp"
              alt="Centauri Asteroid Search Campaign"
              width={578}
              height={431}
              className="h-auto w-full"
            />
          </div>
        </div>
      </section>

      {/* Parceria */}
      <section aria-labelledby="parceria" className="text-center">
        <h2 id="parceria" className="sr-only">
          Parceria
        </h2>
        <p className="display text-2xl text-white sm:text-4xl">{settings.partnershipTitle}</p>
        <p className="mt-1 text-sm font-semibold uppercase tracking-[0.3em] text-star-400">
          {settings.partnershipSubtitle}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-6">
          <div className="flex h-24 items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-5">
            <Image src="/logo-centauri.png" alt="" width={64} height={64} />
            <span className="text-left text-sm font-semibold leading-tight text-white">
              Comunidade
              <br />
              Centauri
            </span>
          </div>
          <span aria-hidden="true" className="text-2xl text-brand-200">
            ×
          </span>
          <div className="flex h-24 items-center rounded-xl border border-white/10 bg-black px-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- imagem do painel, servida pelo servidor */}
            <img src={partnerLogo} alt={settings.partnerLogoAlt} className="h-16 w-auto" />
          </div>
        </div>
      </section>

      {/* Indicadores */}
      <section aria-labelledby="numeros">
        <h2 id="numeros" className="sr-only">
          Resultados das campanhas
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat value={t.campaigns} label="campanhas concluídas" />
          <Stat value={t.teams} label="equipes participantes" />
          <Stat value={t.participants} label="participantes" />
          <Stat value={t.preliminary} label="detecções preliminares" note="ainda não são asteroides confirmados" />
        </div>
      </section>

      {/* Sobre */}
      <section aria-labelledby="sobre" className="grid items-center gap-8 lg:grid-cols-2">
        <div>
          <SectionTitle id="sobre" eyebrow="A iniciativa" title="Investigue o Universo" icon="telescope" />
          <div className="space-y-4 text-brand-100">
            {paragraphs(settings.description).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </div>
        <figure className="space-y-2">
          <Image
            src="/defesa-planetaria/pan-starrs.webp"
            alt="Cúpula aberta do telescópio Pan-STARRS acima das nuvens, ao pôr do sol, no Havaí"
            width={1600}
            height={1071}
            sizes="(min-width: 1024px) 560px, 100vw"
            className="h-auto w-full rounded-xl border border-white/10"
          />
          <figcaption className="text-xs text-brand-200">Telescópio Pan-STARRS, Haleakalā, Havaí.</figcaption>
        </figure>
      </section>

      <p className="display text-center text-3xl text-star-400 sm:text-5xl">{settings.highlight}</p>

      {/* Campanhas */}
      <section id="campanhas" aria-labelledby="campanhas-titulo" className="scroll-mt-24">
        <SectionTitle
          id="campanhas-titulo"
          eyebrow="Centro de operações"
          title="Campanhas de busca por asteroides"
          icon="target"
        >
          <p>
            {groups.current.length
              ? `Agora: ${groups.current.map((c) => c.title).join(" e ")}.`
              : groups.next
                ? `Próxima campanha: ${groups.next.title}.`
                : "Novas campanhas serão anunciadas aqui."}
          </p>
        </SectionTitle>
        {ordered.length === 0 ? (
          <Panel>Nenhuma campanha publicada ainda.</Panel>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {ordered.map((c) => (
              <CampaignCardView key={c.id} c={c} now={now} loggedIn={Boolean(actor.userId)} />
            ))}
          </div>
        )}
        <p className="mt-4 text-xs text-brand-200">
          Detecções preliminares são objetos em movimento identificados pelas equipes e enviados para conferência. Só
          viram asteroides confirmados depois de novas observações independentes.
        </p>
      </section>

      {/* Áreas */}
      <section aria-labelledby="areas">
        <SectionTitle id="areas" eyebrow="Para os participantes" title="Sua estação de trabalho" icon="radar" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {AREAS.map((a) => (
            <Link
              key={a.href}
              href={member ? a.href : `/entrar?next=${encodeURIComponent(a.href)}`}
              className="lift group flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-5 hover:border-star-400/50"
            >
              <span className="icon-tile">
                <Icon name={a.icon} />
              </span>
              <span className="font-semibold text-white group-hover:text-star-400">{a.title}</span>
              <span className="text-sm text-brand-100">{a.text}</span>
              {!member ? (
                <span className="mt-auto flex items-center gap-1 text-xs text-brand-200">
                  <Icon name="lock" className="h-3.5 w-3.5" /> Exige conta gratuita
                </span>
              ) : null}
            </Link>
          ))}
        </div>
        <figure className="mt-6 grid items-center gap-4 rounded-xl border border-white/10 bg-white/[0.04] p-4 md:grid-cols-[auto_1fr]">
          <Image
            src="/defesa-planetaria/astrometrica.webp"
            alt="Tela de um software de astrometria com quatro imagens do mesmo campo do céu, usadas para encontrar objetos em movimento"
            width={500}
            height={406}
            className="h-auto w-full max-w-xs rounded-lg"
          />
          <figcaption className="text-sm text-brand-100">
            Nas campanhas, as equipes comparam imagens do mesmo campo do céu feitas em horários diferentes. O que se
            move entre elas pode ser um asteroide. Com um software de astrometria, os participantes medem a posição do
            objeto e enviam o relatório para conferência.
          </figcaption>
        </figure>
      </section>

      {/* Como participar */}
      <section id="como-participar" aria-labelledby="participar" className="scroll-mt-24">
        <Panel className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <SectionTitle id="participar" eyebrow="Faça parte" title="Como participar" icon="rocket" />
            <div className="space-y-2 whitespace-pre-line text-brand-100">{settings.howToParticipate}</div>
          </div>
          {!actor.userId ? (
            <div className="flex flex-col gap-2">
              <Link
                href="/cadastrar"
                className="rounded-md bg-star-400 px-5 py-3 text-center font-semibold text-brand-900 hover:bg-star-500"
              >
                Criar conta gratuita
              </Link>
              <Link href="/entrar?next=/defesa-planetaria" className="text-center text-sm underline underline-offset-2">
                Já tenho conta
              </Link>
            </div>
          ) : (
            <Link
              href="/defesa-planetaria/meu-programa"
              className="rounded-md bg-star-400 px-5 py-3 text-center font-semibold text-brand-900 hover:bg-star-500"
            >
              Meu programa
            </Link>
          )}
        </Panel>
        <p className="mt-4 text-xs text-brand-200">
          A pontuação, as medalhas e os certificados da Defesa Planetária reconhecem a participação na Comunidade
          Centauri. Não são certificações da NASA nem da IASC, nem reconhecimento científico oficial de descobertas.
        </p>
      </section>
    </div>
  );
}
