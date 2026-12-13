import Image from "next/image";
import Link from "next/link";
import { signOutAction } from "@/app/(auth)/actions";
import { Icon, type IconName } from "@/components/icons";
import { NavMenu } from "@/components/nav-menu";
import { SiteSearch } from "@/components/site-search";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { canSeeModerationQueue } from "@/modules/moderation";
import { unreadCount } from "@/modules/notifications";
import { can } from "@/modules/permissions";

type NavItem = { href: string; label: string; icon: IconName; audience: "public" | "account" | "guest" };

/**
 * Menu "Explorar", por categorias. `public` aparece para todos; `account`, só para quem entrou (D-040);
 * `guest`, só para visitantes (quem entrou vê a versão completa em outro item).
 * As páginas continuam protegidas no servidor: o menu nunca é barreira de segurança.
 */
const CATEGORIES: { title: string; items: NavItem[] }[] = [
  {
    title: "Comunidade",
    items: [
      { href: "/forum", label: "Fóruns", icon: "message", audience: "account" },
      { href: "/organizacoes", label: "Organizações", icon: "users", audience: "public" },
      { href: "/makers", label: "Centauri Makers", icon: "wrench", audience: "account" },
      { href: "/assistente", label: "Crie seu clube de astronomia", icon: "rocket", audience: "public" },
      { href: "/selo", label: "Selo Centauri", icon: "award", audience: "account" },
    ],
  },
  {
    title: "Aprender",
    items: [
      { href: "/biblioteca", label: "Biblioteca", icon: "book", audience: "public" },
      { href: "/cursos", label: "Cursos e eventos", icon: "cap", audience: "public" },
      { href: "/certificados", label: "Validar certificado", icon: "award", audience: "public" },
    ],
  },
  {
    title: "Céu",
    items: [
      { href: "/calendario", label: "Calendário astronômico", icon: "calendar", audience: "public" },
      { href: "/iss", label: "Estação Espacial (ISS)", icon: "telescope", audience: "public" },
      { href: "/defesa-planetaria", label: "Defesa Planetária", icon: "shield", audience: "public" },
    ],
  },
  {
    title: "Clube Centauri",
    items: [
      { href: "/sobre", label: "Sobre a Comunidade", icon: "sparkles", audience: "public" },
      { href: "/conteudos", label: "Conteúdos do Clube", icon: "radio", audience: "account" },
      { href: "/blog", label: "Blog", icon: "book", audience: "guest" },
      { href: "/links", label: "Links do Clube", icon: "external", audience: "public" },
      { href: "/suporte", label: "Suporte", icon: "message", audience: "public" },
    ],
  },
];

/** Destaque do menu: o caminho para criar um clube de astronomia (a página pede login se preciso). */
const CREATE_CLUB = { href: "/assistente", label: "Crie seu clube de astronomia" } as const;

const itemClass = "flex items-center gap-2 rounded px-2 py-1.5 hover:bg-brand-800";
const panelClass = "absolute z-30 mt-2 rounded-xl bg-brand-900 p-4 text-sm text-white shadow-xl ring-1 ring-white/15";
const triggerClass =
  "flex items-center gap-1.5 rounded px-2 py-1.5 font-semibold hover:bg-brand-800 group-open:bg-brand-800";

/** Cabeçalho no modelo "Explorar + logo ao centro + poucos itens à direita"; no celular, um único menu. */
export async function SiteHeader() {
  const actor = await getCurrentActor().catch(() => null);
  const loggedIn = Boolean(actor?.userId);
  const isAdmin = actor ? can(actor, "admin.panel.access") : false;
  const isModerator = actor?.userId ? canSeeModerationQueue(actor) : false;
  const supporter = Boolean(actor?.userId && actor.entitlements.supporter);
  const unread = actor?.userId ? await unreadCount(getDb(), actor).catch(() => 0) : 0;

  const categories = CATEGORIES.map((c) => ({
    ...c,
    items: c.items.filter((item) => (loggedIn ? item.audience !== "guest" : item.audience !== "account")),
  })).filter((c) => c.items.length > 0);

  const categoryLists = categories.map((c) => (
    <div key={c.title}>
      <p className="px-2 text-xs font-semibold uppercase tracking-wider text-star-400">{c.title}</p>
      <ul className="mt-1 space-y-0.5">
        {c.items.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className={itemClass}>
              <Icon name={item.icon} className="h-4 w-4 shrink-0 text-brand-200" />
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  ));

  const featuredClub = (
    <Link
      href={CREATE_CLUB.href}
      className="flex items-center gap-3 rounded-lg bg-star-400 p-3 text-brand-900 hover:bg-star-500"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-brand-900 text-star-400">
        <Icon name="rocket" className="h-5 w-5" />
      </span>
      <span>
        <span className="block font-extrabold uppercase tracking-wide [font-family:var(--font-display)]">
          {CREATE_CLUB.label}
        </span>
        <span className="block text-xs font-medium">
          Responda algumas perguntas e receba um plano completo para tirar o clube do papel.
        </span>
      </span>
    </Link>
  );

  const badge =
    unread > 0 ? (
      <span className="rounded-full bg-star-400 px-1.5 text-xs font-bold text-brand-900">
        {unread > 99 ? "99+" : unread}
        <span className="sr-only"> não lidas</span>
      </span>
    ) : null;

  const supporterLink = (
    <Link
      href={supporter ? "/painel" : "/apoiador"}
      className="flex items-center gap-1.5 whitespace-nowrap rounded px-2 py-1.5 font-semibold text-star-400 hover:bg-brand-800"
    >
      <Icon name="heart" className="h-4 w-4" />
      {supporter ? "Área do apoiador" : "Seja apoiador"}
    </Link>
  );

  const accountLinks = (
    <>
      <Link href="/conta" className={itemClass}>
        Minha conta
      </Link>
      <Link href="/notificacoes" className={itemClass}>
        Notificações {badge}
      </Link>
      {isModerator ? (
        <Link href="/moderacao" className={itemClass}>
          Moderação
        </Link>
      ) : null}
      {isAdmin ? (
        <Link href="/admin" className={itemClass}>
          Painel administrativo
        </Link>
      ) : null}
      <form action={signOutAction}>
        <button type="submit" className={`${itemClass} w-full text-left`}>
          Sair
        </button>
      </form>
    </>
  );

  const guestLinks = (
    <>
      <Link href="/entrar" className="rounded px-2 py-1.5 hover:bg-brand-800">
        Entrar
      </Link>
      <Link
        href="/cadastrar"
        className="whitespace-nowrap rounded bg-star-400 px-3 py-1.5 text-center font-semibold text-brand-900 hover:bg-star-500"
      >
        Criar conta
      </Link>
    </>
  );

  const brand = (
    <Link
      href="/"
      className="flex shrink-0 items-center gap-2 text-xl font-bold uppercase tracking-wide whitespace-nowrap [font-family:var(--font-display)]"
    >
      <Image src="/logo-centauri.png" alt="" width={36} height={36} priority />
      Comunidade Centauri
    </Link>
  );

  return (
    <header className="border-b border-white/10 bg-space-950 text-white">
      {/* Computador: Explorar à esquerda, logo ao centro, busca, apoiador e conta à direita. */}
      <nav
        aria-label="Principal"
        className="mx-auto hidden max-w-6xl items-center justify-between gap-3 px-4 py-3 text-sm lg:flex"
      >
        <div className="flex flex-1 items-center gap-1">
          <NavMenu
            summary={
              <>
                <Icon name="globe" className="h-4 w-4" />
                Explorar
                <Icon name="chevron" className="h-4 w-4 transition-transform group-open:rotate-180" />
              </>
            }
            summaryClassName={`${triggerClass} text-base`}
            panelClassName={`${panelClass} left-0 grid w-[44rem] max-w-[calc(100vw-2rem)] grid-cols-4 gap-4`}
          >
            <div className="col-span-4">{featuredClub}</div>
            {categoryLists}
          </NavMenu>
          <Link
            href={CREATE_CLUB.href}
            className="flex items-center gap-1.5 whitespace-nowrap rounded px-2 py-1.5 font-semibold text-star-400 hover:bg-brand-800"
          >
            <Icon name="rocket" className="h-4 w-4" />
            <span className="xl:hidden">Crie seu clube</span>
            <span className="hidden xl:inline">{CREATE_CLUB.label}</span>
          </Link>
          <Link
            href="/defesa-planetaria"
            className="flex items-center gap-1.5 whitespace-nowrap rounded px-2 py-1.5 hover:bg-brand-800"
          >
            <Icon name="shield" className="h-4 w-4 text-star-400" />
            Defesa Planetária
          </Link>
        </div>
        {brand}
        <div className="flex flex-1 items-center justify-end gap-1">
          <SiteSearch variant="desktop" />
          {supporterLink}
          {loggedIn ? (
            <NavMenu
              summary={
                <>
                  <Icon name="user" className="h-4 w-4" />
                  <span>Conta</span>
                  {badge}
                  <Icon name="chevron" className="h-4 w-4 transition-transform group-open:rotate-180" />
                </>
              }
              summaryClassName={triggerClass}
              panelClassName={`${panelClass} right-0 flex w-60 flex-col gap-0.5`}
            >
              {accountLinks}
            </NavMenu>
          ) : (
            guestLinks
          )}
        </div>
      </nav>

      {/* Celular: logo e um único menu com as mesmas categorias. */}
      <div className="flex items-center justify-between gap-4 px-4 py-3 lg:hidden">
        {brand}
        <div className="flex items-center gap-2">
          <SiteSearch variant="mobile" />
          <NavMenu
            summary="Menu"
            summaryClassName="rounded border border-white/40 px-3 py-1 text-sm"
            panelClassName="absolute right-0 z-30 mt-2 max-h-[80vh] w-72 overflow-y-auto rounded-xl bg-brand-900 p-3 text-sm shadow-xl ring-1 ring-white/20"
          >
            <nav aria-label="Principal (celular)" className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                {featuredClub}
                <Link href="/" className={itemClass}>
                  Início
                </Link>
                <Link href="/defesa-planetaria" className={itemClass}>
                  <Icon name="shield" className="h-4 w-4 shrink-0 text-star-400" />
                  Defesa Planetária
                </Link>
                {supporterLink}
              </div>
              {categoryLists}
              <div className="flex flex-col gap-1 border-t border-white/15 pt-3">
                {loggedIn ? accountLinks : guestLinks}
              </div>
            </nav>
          </NavMenu>
        </div>
      </div>
    </header>
  );
}
