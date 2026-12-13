import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import {
  CAMPAIGN_STATUS_LABELS,
  campaignCountdowns,
  formatPeriod,
  type CampaignCard,
  type CampaignStatus,
} from "@/modules/planetary-defense";
import { Countdown } from "./countdown";

/** Cores do indicador luminoso de cada status. */
const STATUS_STYLE: Record<CampaignStatus, { dot: string; ring: string; pulse: boolean }> = {
  awaiting_registration: { dot: "bg-sky-300", ring: "border-sky-300/40 text-sky-200", pulse: false },
  registration_open: { dot: "bg-emerald-400", ring: "border-emerald-400/50 text-emerald-200", pulse: true },
  registration_closed: { dot: "bg-amber-300", ring: "border-amber-300/40 text-amber-200", pulse: false },
  in_progress: { dot: "bg-star-400", ring: "border-star-400/50 text-star-400", pulse: true },
  completed: { dot: "bg-slate-300", ring: "border-white/25 text-slate-200", pulse: false },
  cancelled: { dot: "bg-red-400", ring: "border-red-400/40 text-red-200", pulse: false },
};

export function StatusBadge({ status }: { status: CampaignStatus }) {
  const s = STATUS_STYLE[status];
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider ${s.ring}`}
    >
      <span className="relative flex h-2 w-2" aria-hidden="true">
        {s.pulse ? (
          <span
            className={`absolute inline-flex h-full w-full rounded-full opacity-75 motion-safe:animate-ping ${s.dot}`}
          />
        ) : null}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${s.dot}`} />
      </span>
      {CAMPAIGN_STATUS_LABELS[status]}
    </span>
  );
}

/** Painel escuro com borda sutil (padrão das seções da Defesa Planetária). */
export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-white/10 bg-white/[0.04] p-5 ${className}`}>{children}</div>;
}

export function SectionTitle({
  id,
  eyebrow,
  title,
  icon,
  children,
  level = 2,
}: {
  id: string;
  eyebrow?: string;
  title: string;
  icon?: IconName;
  children?: ReactNode;
  level?: 1 | 2;
}) {
  const H = level === 1 ? "h1" : "h2";
  return (
    <div className="mb-5 space-y-2">
      {eyebrow ? (
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-star-400">
          {icon ? <Icon name={icon} className="h-4 w-4" /> : null}
          {eyebrow}
        </p>
      ) : null}
      <H id={id} className="display text-3xl text-white sm:text-4xl">
        {title}
      </H>
      {children ? <div className="max-w-3xl text-brand-100">{children}</div> : null}
    </div>
  );
}

export function Stat({ value, label, note }: { value: number | string; label: string; note?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-space-950/60 p-4 text-center">
      <p className="display text-4xl text-star-400 tabular-nums sm:text-5xl">{value}</p>
      <p className="mt-1 text-sm font-semibold text-white">{label}</p>
      {note ? <p className="mt-1 text-xs text-brand-200">{note}</p> : null}
    </div>
  );
}

/** Card de campanha do painel CAMPANHAS DE BUSCA POR ASTEROIDES. */
export function CampaignCardView({ c, now, loggedIn }: { c: CampaignCard; now: Date; loggedIn: boolean }) {
  const countdowns = campaignCountdowns(c, now);
  const showResults = c.status === "completed" || c.status === "in_progress" || c.teamsCount > 0;
  const href = `/defesa-planetaria/campanhas/${c.slug}`;
  return (
    <article className="lift flex flex-col gap-4 rounded-xl border border-white/10 bg-gradient-to-b from-brand-900/80 to-space-950/90 p-5 shadow-lg shadow-black/20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-xs uppercase tracking-widest text-brand-200">
          {c.number ? `Campanha ${String(c.number).padStart(2, "0")}` : "Campanha"} · {c.year}
        </p>
        <StatusBadge status={c.status} />
      </div>
      <h3 className="text-lg font-bold leading-snug text-white">
        <Link href={href} className="hover:text-star-400 focus-visible:text-star-400">
          {c.title}
        </Link>
      </h3>
      <dl className="grid gap-2 text-sm">
        <div className="flex gap-2">
          <dt className="w-28 shrink-0 text-brand-200">Realização</dt>
          <dd className="text-white">{formatPeriod(c.startsOn, c.endsOn)}</dd>
        </div>
        {c.registrationStartsOn && c.registrationEndsOn ? (
          <div className="flex gap-2">
            <dt className="w-28 shrink-0 text-brand-200">Inscrições</dt>
            <dd className="text-white">{formatPeriod(c.registrationStartsOn, c.registrationEndsOn)}</dd>
          </div>
        ) : null}
      </dl>
      {showResults ? (
        <div className="grid grid-cols-3 gap-2 text-center">
          <MiniStat value={c.teamsCount} label="equipes" />
          <MiniStat value={c.participantsCount} label="participantes" />
          <MiniStat value={c.preliminaryCount} label="detecções preliminares" />
        </div>
      ) : null}
      {countdowns.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {countdowns.map((cd) => (
            <Countdown key={cd.label} label={cd.label} target={cd.target} initialNow={now.toISOString()} />
          ))}
        </div>
      ) : null}
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        <Link
          href={href}
          className="inline-flex items-center gap-1.5 rounded-md bg-star-400 px-3 py-2 text-sm font-semibold text-brand-900 hover:bg-star-500"
        >
          Ver detalhes <Icon name="arrow" className="h-4 w-4" />
        </Link>
        {c.status === "registration_open" && c.registrationMode !== "none" ? (
          <Link
            href={c.registrationMode === "external" ? c.registrationUrl! : `${href}?aba=sobre#inscricao`}
            target={c.registrationMode === "external" ? "_blank" : undefined}
            rel={c.registrationMode === "external" ? "noopener noreferrer" : undefined}
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/60 px-3 py-2 text-sm font-semibold text-emerald-200 hover:bg-emerald-400/10"
          >
            Inscrever-se
            {c.registrationMode === "external" ? <span className="sr-only"> (abre em nova aba)</span> : null}
          </Link>
        ) : c.status === "awaiting_registration" ? (
          <Link
            href={loggedIn ? "/defesa-planetaria/treinamento" : "/defesa-planetaria#como-participar"}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/30 px-3 py-2 text-sm font-semibold text-white hover:bg-white/10"
          >
            Como participar
          </Link>
        ) : null}
      </div>
    </article>
  );
}

function MiniStat({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-space-950/60 px-1 py-2">
      <p className="display text-2xl text-star-400 tabular-nums">{value}</p>
      <p className="text-[11px] leading-tight text-brand-100">{label}</p>
    </div>
  );
}

/** Navegação interna da Defesa Planetária. */
export const SECTIONS: { href: string; label: string; member: boolean }[] = [
  { href: "/defesa-planetaria", label: "Visão Geral", member: false },
  { href: "/defesa-planetaria/campanhas", label: "Campanhas", member: false },
  { href: "/defesa-planetaria/treinamento", label: "Central de Treinamento", member: true },
  { href: "/defesa-planetaria/estacao", label: "Estação de Análise", member: true },
  { href: "/defesa-planetaria/biblioteca", label: "Biblioteca do Pesquisador", member: true },
  { href: "/defesa-planetaria/meu-programa", label: "Meu Desempenho", member: true },
  { href: "/defesa-planetaria/conquistas", label: "Conquistas", member: true },
  { href: "/defesa-planetaria/certificados", label: "Certificados", member: true },
];

export function MemberGate({ next }: { next: string }) {
  return (
    <Panel className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-center gap-2 text-brand-100">
        <Icon name="lock" className="h-5 w-5 text-star-400" />
        Área dos participantes. Entre na sua conta gratuita para continuar.
      </p>
      <Link
        href={`/entrar?next=${encodeURIComponent(next)}`}
        className="rounded-md bg-star-400 px-4 py-2 text-sm font-semibold text-brand-900 hover:bg-star-500"
      >
        Entrar
      </Link>
    </Panel>
  );
}
