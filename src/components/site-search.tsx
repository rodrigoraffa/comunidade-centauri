"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Icon, type IconName } from "@/components/icons";

type Group = "pages" | "courses" | "library" | "content" | "planetary" | "forums" | "organizations";

interface Result {
  group: Group;
  title: string;
  href: string;
  subtitle: string | null;
  external: boolean;
  requiresLogin: boolean;
}

const GROUPS: { group: Group; label: string; icon: IconName }[] = [
  { group: "pages", label: "Páginas", icon: "compass" },
  { group: "courses", label: "Cursos e eventos", icon: "cap" },
  { group: "library", label: "Biblioteca e Makers", icon: "book" },
  { group: "content", label: "Blog e CentauriCast", icon: "radio" },
  { group: "planetary", label: "Defesa Planetária", icon: "shield" },
  { group: "forums", label: "Fóruns", icon: "message" },
  { group: "organizations", label: "Organizações", icon: "users" },
];

/** Atalhos mostrados antes de digitar. */
const SUGGESTIONS: { title: string; href: string; icon: IconName }[] = [
  { title: "Crie seu clube de astronomia", href: "/assistente", icon: "rocket" },
  { title: "Calendário astronômico", href: "/calendario", icon: "calendar" },
  { title: "Defesa Planetária", href: "/defesa-planetaria", icon: "shield" },
  { title: "Cursos e eventos", href: "/cursos", icon: "cap" },
  { title: "Biblioteca", href: "/biblioteca", icon: "book" },
];

const MIN = 2;

/**
 * Caixa de busca do cabeçalho com autocompletar (D-049). O botão é um link para /busca, então
 * funciona sem JavaScript; com JavaScript abre uma janela (<dialog>) que sugere resultados
 * enquanto a pessoa digita. Atalhos: "/" ou Ctrl+K. Setas escolhem, Enter abre, Esc fecha.
 */
export function SiteSearch({ variant }: { variant: "desktop" | "mobile" }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const id = useId();
  const [query, setQuery] = useState("");
  // Resposta da última busca concluída, com a busca a que se refere.
  const [answer, setAnswer] = useState<{ q: string; results: Result[]; error: boolean }>({
    q: "",
    results: [],
    error: false,
  });
  const [active, setActive] = useState(-1);

  const trimmed = query.trim();
  const searching = trimmed.length >= MIN;
  const results = searching ? answer.results : [];
  const status: "idle" | "loading" | "done" | "error" = !searching
    ? "idle"
    : answer.q !== trimmed
      ? "loading"
      : answer.error
        ? "error"
        : "done";
  // Resultados na ordem dos grupos, cada um com o ícone e o título do grupo quando é o primeiro.
  const ordered = GROUPS.flatMap(({ group, label, icon }) =>
    results.filter((r) => r.group === group).map((r, k) => ({ ...r, icon, heading: k === 0 ? label : null })),
  );
  // Lista navegável: sugestões (sem busca) ou resultados + "ver todos".
  const options: { href: string; external: boolean }[] = searching
    ? [...ordered, { href: `/busca?q=${encodeURIComponent(trimmed)}`, external: false }]
    : SUGGESTIONS.map((s) => ({ href: s.href, external: false }));

  const open = useCallback(() => {
    const d = dialogRef.current;
    if (!d || d.open) return;
    d.showModal();
    requestAnimationFrame(() => inputRef.current?.select());
  }, []);
  const close = useCallback(() => dialogRef.current?.close(), []);

  // Fecha ao trocar de página.
  useEffect(() => {
    close();
  }, [pathname, close]);

  // Atalhos de teclado (só um dos dois componentes, o do computador, escuta).
  useEffect(() => {
    if (variant !== "desktop") return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, select, [contenteditable='true']");
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        openVisible();
      } else if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        openVisible();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [variant]);

  // Busca com espera curta entre teclas; respostas antigas são canceladas.
  useEffect(() => {
    if (!searching) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/busca?q=${encodeURIComponent(trimmed)}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { results: Result[] };
        setAnswer({ q: trimmed, results: data.results, error: false });
        setActive(-1);
      } catch (err) {
        if ((err as Error).name !== "AbortError") setAnswer({ q: trimmed, results: [], error: true });
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [trimmed, searching]);

  useEffect(() => {
    if (active < 0) return;
    listRef.current?.querySelector(`#${CSS.escape(`${id}-opt-${active}`)}`)?.scrollIntoView({ block: "nearest" });
  }, [active, id]);

  function go(index: number) {
    const opt = options[index];
    if (!opt) return;
    if (opt.external) {
      window.open(opt.href, "_blank", "noopener");
      return;
    }
    close();
    router.push(opt.href);
  }

  function onInputKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a <= 0 ? options.length - 1 : a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0) go(active);
      else if (searching) go(options.length - 1);
    }
  }

  function onTriggerClick(e: MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    open();
  }

  const optionId = (i: number) => `${id}-opt-${i}`;

  const trigger =
    variant === "desktop" ? (
      <a
        href="/busca"
        onClick={onTriggerClick}
        data-site-search-trigger=""
        aria-haspopup="dialog"
        aria-label="Buscar no site"
        aria-keyshortcuts="/ Control+K"
        title="Buscar no site (atalho: /)"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white hover:bg-brand-800"
      >
        <Icon name="search" className="h-[1.125rem] w-[1.125rem]" />
      </a>
    ) : (
      <a
        href="/busca"
        onClick={onTriggerClick}
        data-site-search-trigger=""
        aria-haspopup="dialog"
        aria-label="Buscar no site"
        className="flex h-8 w-8 items-center justify-center rounded border border-white/40"
      >
        <Icon name="search" className="h-4 w-4" />
      </a>
    );

  return (
    <>
      {trigger}
      <dialog
        ref={dialogRef}
        aria-label="Buscar no site"
        onClick={(e) => {
          // Clique no fundo escuro fecha.
          if (e.target === dialogRef.current) close();
        }}
        className="m-0 mx-auto mt-3 max-h-[calc(100dvh-1.5rem)] w-[min(42rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-space-950/70 sm:mt-[10vh] sm:max-h-[75vh]"
      >
        <div className="flex max-h-[inherit] flex-col">
          <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
            <Icon name="search" className="h-5 w-5 shrink-0 text-brand-700" />
            <label htmlFor={`${id}-input`} className="sr-only">
              O que você procura?
            </label>
            <input
              ref={inputRef}
              id={`${id}-input`}
              type="search"
              role="combobox"
              aria-expanded="true"
              aria-controls={`${id}-list`}
              aria-autocomplete="list"
              aria-activedescendant={active >= 0 ? optionId(active) : undefined}
              autoComplete="off"
              enterKeyHint="search"
              maxLength={80}
              placeholder="Buscar páginas, cursos, materiais, textos…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(-1);
              }}
              onKeyDown={onInputKey}
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-slate-400"
            />
            <button
              type="button"
              onClick={close}
              className="shrink-0 rounded px-2 py-1 text-sm text-slate-600 hover:bg-slate-100"
            >
              <span className="hidden sm:inline">Esc</span>
              <span className="sm:hidden">Fechar</span>
            </button>
          </div>

          <div className="overflow-y-auto overscroll-contain">
            <ul ref={listRef} id={`${id}-list`} role="listbox" aria-label="Resultados" className="p-2">
              {!searching ? (
                <>
                  <li role="presentation" className="px-3 pb-1 pt-2 text-xs font-semibold uppercase text-slate-500">
                    Atalhos
                  </li>
                  {SUGGESTIONS.map((s, i) => {
                    return (
                      <li
                        key={s.href}
                        id={optionId(i)}
                        role="option"
                        aria-selected={active === i}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => go(i)}
                        className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${active === i ? "bg-brand-50" : ""}`}
                      >
                        <Icon name={s.icon} className="h-4 w-4 shrink-0 text-brand-700" />
                        {s.title}
                      </li>
                    );
                  })}
                </>
              ) : (
                <>
                  {ordered.flatMap((r, i) => [
                    r.heading ? (
                      <li
                        key={`h-${r.group}`}
                        role="presentation"
                        className="px-3 pb-1 pt-3 text-xs font-semibold uppercase text-slate-500"
                      >
                        {r.heading}
                      </li>
                    ) : null,
                    <li
                      key={`${r.group}-${r.href}`}
                      id={optionId(i)}
                      role="option"
                      aria-selected={active === i}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => go(i)}
                      className={`flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2 ${active === i ? "bg-brand-50" : ""}`}
                    >
                      <Icon name={r.icon} className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          <Highlight text={r.title} query={trimmed} />
                          {r.external ? (
                            <>
                              <Icon name="external" className="ml-1 inline h-3.5 w-3.5 text-slate-500" />
                              <span className="sr-only"> (abre em nova aba)</span>
                            </>
                          ) : null}
                        </span>
                        {r.subtitle ? (
                          <span className="block truncate text-sm text-slate-600">{r.subtitle}</span>
                        ) : null}
                      </span>
                      {r.requiresLogin ? (
                        <span className="mt-0.5 flex shrink-0 items-center gap-1 text-xs text-slate-500">
                          <Icon name="lock" className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Entre para acessar</span>
                          <span className="sr-only sm:hidden">Entre para acessar</span>
                        </span>
                      ) : null}
                    </li>,
                  ])}
                  {(() => {
                    const i = ordered.length;
                    return (
                      <li
                        id={optionId(i)}
                        role="option"
                        aria-selected={active === i}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => go(i)}
                        className={`mt-1 flex cursor-pointer items-center gap-3 rounded-lg border-t border-slate-100 px-3 py-2.5 font-semibold text-brand-700 ${active === i ? "bg-brand-50" : ""}`}
                      >
                        <Icon name="arrow" className="h-4 w-4 shrink-0" />
                        Ver todos os resultados para “{trimmed}”
                      </li>
                    );
                  })()}
                </>
              )}
            </ul>
            <p className="sr-only" role="status" aria-live="polite">
              {searching && status === "done"
                ? results.length === 0
                  ? "Nenhum resultado."
                  : `${results.length} ${results.length === 1 ? "resultado" : "resultados"}.`
                : ""}
            </p>
            {searching && status === "done" && results.length === 0 ? (
              <p className="px-5 pb-4 text-sm text-slate-600">Nada encontrado ainda. Tente outra palavra.</p>
            ) : null}
            {searching && status === "loading" && results.length === 0 ? (
              <p className="px-5 pb-4 text-sm text-slate-500">Buscando…</p>
            ) : null}
            {status === "error" ? (
              <p className="px-5 pb-4 text-sm text-red-700">Não foi possível buscar agora. Tente de novo.</p>
            ) : null}
          </div>
          <p className="hidden border-t border-slate-200 px-4 py-2 text-xs text-slate-500 sm:block">
            ↑ ↓ para escolher · Enter para abrir · Esc para fechar · atalho “/” em qualquer página
          </p>
        </div>
      </dialog>
    </>
  );
}

/** Abre a busca visível na tela (computador ou celular). */
function openVisible() {
  const triggers = document.querySelectorAll<HTMLAnchorElement>("[data-site-search-trigger]");
  for (const t of triggers) {
    if (t.offsetParent !== null) {
      t.click();
      return;
    }
  }
}

/** Destaca no título as palavras buscadas, sem diferenciar acentos. */
function Highlight({ text, query }: { text: string; query: string }) {
  const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  // Cada caractere do texto vira um caractere sem acento, mantendo as posições.
  const chars = text.split("");
  const folded = chars.map((c) => fold(c).charAt(0) || c).join("");
  const terms = fold(query)
    .split(/\s+/)
    .filter((t) => t.length >= MIN);
  if (terms.length === 0) return <>{text}</>;
  const marks = new Array<boolean>(text.length).fill(false);
  for (const term of terms) {
    let from = 0;
    for (;;) {
      const at = folded.indexOf(term, from);
      if (at < 0) break;
      for (let k = at; k < at + term.length; k++) marks[k] = true;
      from = at + term.length;
    }
  }
  const parts: { s: string; m: boolean }[] = [];
  chars.forEach((c, k) => {
    const last = parts[parts.length - 1];
    if (last && last.m === marks[k]) last.s += c;
    else parts.push({ s: c, m: Boolean(marks[k]) });
  });
  return (
    <>
      {parts.map((p, k) =>
        p.m ? (
          <mark key={k} className="rounded-sm bg-star-400/30 text-inherit">
            {p.s}
          </mark>
        ) : (
          <span key={k}>{p.s}</span>
        ),
      )}
    </>
  );
}
