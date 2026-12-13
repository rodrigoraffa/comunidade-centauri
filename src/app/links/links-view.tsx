"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";
import type { ClubLink, ClubLinkGroup } from "@/modules/site";

/** Link já com o destino resumido (calculado no servidor). */
export type ViewLink = ClubLink & { domain: string; thumbnail: boolean };
export type ViewGroup = Omit<ClubLinkGroup, "links"> & { links: ViewLink[] };

type Mode = "cards" | "text";
const STORAGE_KEY = "centauri-links-modo";

const CHANGE_EVENT = "centauri-links-modo";
/** Usado quando o navegador não deixa guardar (navegação privada): vale só nesta visita. */
let memoryMode: Mode | null = null;

function readMode(): Mode {
  if (memoryMode) return memoryMode;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "text" ? "text" : "cards";
  } catch {
    return "cards";
  }
}

function saveMode(next: Mode) {
  memoryMode = null;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    memoryMode = next;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

const MODES: { id: Mode; label: string }[] = [
  { id: "cards", label: "Com imagem" },
  { id: "text", label: "Só texto" },
];

/** Link interno abre aqui; externo abre em nova aba. */
function Anchor({ link, className, children }: { link: ViewLink; className: string; children: React.ReactNode }) {
  if (link.href.startsWith("/")) {
    return (
      <Link href={link.href} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <span className="sr-only"> (abre em nova aba)</span>
    </a>
  );
}

function CardLink({ link }: { link: ViewLink }) {
  return (
    <Anchor
      link={link}
      className="lift group flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-white/5 text-left shadow-lg backdrop-blur-sm hover:border-star-400/70 hover:bg-white/10"
    >
      {link.image && link.imageSize && !link.thumbnail ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagens externas do Linktree do Clube
        <img
          src={link.image}
          alt=""
          width={link.imageSize[0]}
          height={link.imageSize[1]}
          loading="lazy"
          className="h-auto w-full bg-space-950"
        />
      ) : null}
      <span className="flex items-center gap-3 p-4">
        {link.image && link.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element -- imagens externas do Linktree do Clube
          <img
            src={link.image}
            alt=""
            width={56}
            height={56}
            loading="lazy"
            className="h-14 w-14 shrink-0 rounded-lg object-cover"
          />
        ) : link.image ? null : (
          <span className="icon-tile shrink-0">
            <Icon name={link.icon} className="h-5 w-5" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block font-semibold leading-snug">{link.title}</span>
          {link.description ? <span className="mt-0.5 block text-sm text-brand-100">{link.description}</span> : null}
        </span>
        <Icon
          name={link.href.startsWith("/") ? "arrow" : "external"}
          className="h-4 w-4 shrink-0 text-star-400 transition-transform group-hover:translate-x-0.5"
        />
      </span>
    </Anchor>
  );
}

function TextLink({ link }: { link: ViewLink }) {
  return (
    <Anchor
      link={link}
      className="flex items-baseline justify-between gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-white/10"
    >
      <span className="min-w-0">
        <span className="font-medium underline decoration-star-400/60 underline-offset-4">{link.title}</span>
        <span className="block truncate text-xs text-brand-200">{link.domain}</span>
      </span>
      <Icon name={link.href.startsWith("/") ? "arrow" : "external"} className="h-4 w-4 shrink-0 text-star-400" />
    </Anchor>
  );
}

export function LinksView({ groups }: { groups: readonly ViewGroup[] }) {
  // Escolha guardada no navegador; o servidor sempre desenha "com imagem".
  const mode = useSyncExternalStore(subscribe, readMode, () => "cards" as Mode);

  return (
    <div className="mt-8 w-full">
      <div
        role="group"
        aria-label="Formato dos links"
        className="mx-auto inline-flex rounded-full border border-white/20 bg-white/5 p-1 text-sm"
      >
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={mode === m.id}
            onClick={() => saveMode(m.id)}
            className={
              mode === m.id
                ? "rounded-full bg-star-400 px-4 py-1.5 font-semibold text-brand-900"
                : "rounded-full px-4 py-1.5 font-semibold text-white hover:bg-white/10"
            }
          >
            {m.label}
          </button>
        ))}
      </div>

      <nav aria-label="Grupos de links" className="mt-5 flex flex-wrap justify-center gap-2 text-xs">
        {groups.map((g) => (
          <a
            key={g.id}
            href={`#${g.id}`}
            className="rounded-full border border-white/15 px-3 py-1 text-brand-100 hover:border-star-400 hover:text-white"
          >
            {g.title}
          </a>
        ))}
      </nav>

      <div className="mt-8 space-y-10">
        {groups.map((g) => (
          <section key={g.id} id={g.id} aria-labelledby={`${g.id}-titulo`} className="scroll-mt-24">
            <h2 id={`${g.id}-titulo`} className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-star-400">
              {g.title}
            </h2>
            {mode === "cards" ? (
              <ul className="space-y-3">
                {g.links.map((link) => (
                  <li key={link.title}>
                    <CardLink link={link} />
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="divide-y divide-white/10 rounded-2xl border border-white/15 bg-white/5">
                {g.links.map((link) => (
                  <li key={link.title}>
                    <TextLink link={link} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
