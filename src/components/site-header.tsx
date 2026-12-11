import Image from "next/image";
import Link from "next/link";
import { signOutAction } from "@/app/(auth)/actions";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { canSeeModerationQueue } from "@/modules/moderation";
import { unreadCount } from "@/modules/notifications";
import { can } from "@/modules/permissions";

/**
 * Itens do menu por nível de acesso (D-040). `public` aparece para todos; `account`, só para quem entrou
 * (as páginas continuam protegidas no servidor: o menu nunca é barreira de segurança).
 */
const NAV: { href: string; label: string; audience: "public" | "account" }[] = [
  { href: "/", label: "Início", audience: "public" },
  { href: "/sobre", label: "Sobre", audience: "public" },
  { href: "/forum", label: "Fóruns", audience: "account" },
  { href: "/organizacoes", label: "Organizações", audience: "public" },
  { href: "/biblioteca", label: "Biblioteca", audience: "public" },
  { href: "/makers", label: "Makers", audience: "account" },
  { href: "/calendario", label: "Calendário", audience: "public" },
  { href: "/iss", label: "ISS", audience: "public" },
  { href: "/cursos", label: "Cursos", audience: "public" },
];

/** Cabeçalho com navegação; no celular o menu abre num <details> (funciona sem JavaScript). */
export async function SiteHeader() {
  const actor = await getCurrentActor().catch(() => null);
  const loggedIn = Boolean(actor?.userId);
  const isAdmin = actor ? can(actor, "admin.panel.access") : false;
  const isModerator = actor?.userId ? canSeeModerationQueue(actor) : false;
  const supporter = Boolean(actor?.userId && actor.entitlements.supporter);
  const unread = actor?.userId ? await unreadCount(getDb(), actor).catch(() => 0) : 0;

  const links = (
    <>
      {NAV.filter((item) => loggedIn || item.audience === "public").map((item) => (
        <Link key={item.href} href={item.href} className="rounded px-2 py-1 hover:bg-brand-800">
          {item.label}
        </Link>
      ))}
      <Link
        href={supporter ? "/painel" : "/apoiador"}
        className="rounded px-2 py-1 font-semibold text-star-400 hover:bg-brand-800"
      >
        {supporter ? "Área do apoiador" : "Seja apoiador"}
      </Link>
      {isModerator ? (
        <Link href="/moderacao" className="rounded px-2 py-1 hover:bg-brand-800">
          Moderação
        </Link>
      ) : null}
      {isAdmin ? (
        <Link href="/admin" className="rounded px-2 py-1 hover:bg-brand-800">
          Painel
        </Link>
      ) : null}
      {loggedIn ? (
        <>
          <Link href="/notificacoes" className="rounded px-2 py-1 hover:bg-brand-800">
            Notificações
            {unread > 0 ? (
              <span className="ml-1 rounded-full bg-star-400 px-1.5 text-xs font-bold text-brand-900">
                {unread > 99 ? "99+" : unread}
                <span className="sr-only"> não lidas</span>
              </span>
            ) : null}
          </Link>
          <Link href="/conta" className="rounded px-2 py-1 hover:bg-brand-800">
            Minha conta
          </Link>
          <form action={signOutAction}>
            <button type="submit" className="rounded px-2 py-1 text-left hover:bg-brand-800">
              Sair
            </button>
          </form>
        </>
      ) : (
        <>
          <Link href="/entrar" className="rounded px-2 py-1 hover:bg-brand-800">
            Entrar
          </Link>
          <Link
            href="/cadastrar"
            className="rounded bg-star-400 px-3 py-1 font-semibold text-brand-900 hover:bg-star-500"
          >
            Criar conta
          </Link>
        </>
      )}
    </>
  );

  return (
    <header className="border-b border-white/10 bg-space-950 text-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link
          href="/"
          className="flex items-center gap-2 text-xl font-bold uppercase tracking-wide [font-family:var(--font-display)]"
        >
          <Image src="/logo-centauri.png" alt="" width={36} height={36} priority />
          Comunidade Centauri
        </Link>
        <nav aria-label="Principal" className="hidden items-center gap-2 text-sm md:flex">
          {links}
        </nav>
        <details className="relative md:hidden">
          <summary className="cursor-pointer list-none rounded border border-white/40 px-3 py-1 text-sm">Menu</summary>
          <nav
            aria-label="Principal (celular)"
            className="absolute right-0 z-10 mt-2 flex w-56 flex-col gap-1 rounded-lg bg-brand-900 p-2 text-sm shadow-lg ring-1 ring-white/20"
          >
            {links}
          </nav>
        </details>
      </div>
    </header>
  );
}
