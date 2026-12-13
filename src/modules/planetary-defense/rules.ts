/**
 * Regras puras da Defesa Planetária (D-046): status das campanhas pelas datas,
 * contadores regressivos, organização em atual/próxima/histórico, vídeos do
 * YouTube e desbloqueio de conquistas. Sem banco: testáveis linha a linha.
 */

export const TZ = "America/Sao_Paulo";

export type CampaignStatus =
  "awaiting_registration" | "registration_open" | "registration_closed" | "in_progress" | "completed" | "cancelled";

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  awaiting_registration: "Aguardando inscrições",
  registration_open: "Inscrições abertas",
  registration_closed: "Inscrições encerradas",
  in_progress: "Campanha em andamento",
  completed: "Concluída",
  cancelled: "Cancelada",
};

export interface CampaignDates {
  registrationStartsOn: string | null;
  registrationEndsOn: string | null;
  startsOn: string;
  endsOn: string;
  statusOverride: CampaignStatus | null;
}

/** Data de hoje (AAAA-MM-DD) no fuso de São Paulo. */
export function todayInSaoPaulo(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    now,
  );
}

/**
 * Status calculado pelas datas (dias inteiros, fuso de São Paulo). O status manual
 * da administração vence o calculado.
 */
export function campaignStatus(c: CampaignDates, now: Date = new Date()): CampaignStatus {
  if (c.statusOverride) return c.statusOverride;
  const today = todayInSaoPaulo(now);
  if (today > c.endsOn) return "completed";
  if (today >= c.startsOn) return "in_progress";
  if (c.registrationStartsOn && c.registrationEndsOn) {
    if (today < c.registrationStartsOn) return "awaiting_registration";
    if (today <= c.registrationEndsOn) return "registration_open";
  }
  return "registration_closed";
}

/** Início do dia (00:00 de São Paulo, UTC−3, sem horário de verão desde 2019) como instante. */
export function startOfDaySaoPaulo(day: string): Date {
  return new Date(`${day}T00:00:00-03:00`);
}

export interface Countdown {
  label: string;
  /** Instante alvo (ISO), calculado das datas configuradas. */
  target: string;
}

/**
 * Contadores da campanha: abertura das inscrições e início da campanha. Nenhum
 * para campanha concluída ou cancelada, nem para datas que já passaram.
 */
export function campaignCountdowns(c: CampaignDates, now: Date = new Date()): Countdown[] {
  const status = campaignStatus(c, now);
  if (status === "completed" || status === "cancelled" || status === "in_progress") return [];
  const out: Countdown[] = [];
  if (c.registrationStartsOn) {
    const t = startOfDaySaoPaulo(c.registrationStartsOn);
    if (t.getTime() > now.getTime()) out.push({ label: "Abertura das inscrições", target: t.toISOString() });
  }
  const start = startOfDaySaoPaulo(c.startsOn);
  if (start.getTime() > now.getTime()) out.push({ label: "Início da campanha", target: start.toISOString() });
  return out;
}

/** Partes do contador (dias, horas, minutos, segundos) até o alvo; tudo zero quando passou. */
export function countdownParts(target: Date, now: Date = new Date()) {
  const total = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
  return {
    total,
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

/** Inscrição pelo site aberta agora? */
export function canApplyNow(c: CampaignDates & { registrationMode: string }, now: Date = new Date()): boolean {
  return c.registrationMode === "internal" && campaignStatus(c, now) === "registration_open";
}

/**
 * Organiza as campanhas: atuais (inscrições abertas ou em andamento, pode haver
 * mais de uma), próximas (por data de início) e histórico (concluídas, mais
 * recente primeiro). Canceladas vão para o histórico.
 */
export function groupCampaigns<T extends CampaignDates>(campaigns: readonly T[], now: Date = new Date()) {
  const current: T[] = [];
  const upcoming: T[] = [];
  const past: T[] = [];
  for (const c of campaigns) {
    const s = campaignStatus(c, now);
    if (s === "registration_open" || s === "in_progress") current.push(c);
    else if (s === "completed" || s === "cancelled") past.push(c);
    else upcoming.push(c);
  }
  const byStart = (a: T, b: T) => a.startsOn.localeCompare(b.startsOn);
  current.sort(byStart);
  upcoming.sort(byStart);
  past.sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  return { current, upcoming, past, next: upcoming[0] ?? null };
}

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function dayParts(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return { y: y!, m: m!, d: d! };
}

/** "05 de novembro de 2026". */
export function formatDay(day: string): string {
  const { y, m, d } = dayParts(day);
  return `${String(d).padStart(2, "0")} de ${MONTHS[m - 1]} de ${y}`;
}

/** "05 de novembro a 09 de dezembro de 2026" (ano repetido só quando muda). */
export function formatPeriod(start: string, end: string): string {
  const a = dayParts(start);
  const b = dayParts(end);
  const left =
    a.y === b.y
      ? `${String(a.d).padStart(2, "0")} de ${MONTHS[a.m - 1]}`
      : `${String(a.d).padStart(2, "0")} de ${MONTHS[a.m - 1]} de ${a.y}`;
  return `${left} a ${formatDay(end)}`;
}

/**
 * Extrai o identificador de 11 caracteres de uma URL do YouTube (watch, youtu.be,
 * shorts, embed, live) ou aceita o próprio identificador. null se não reconhecer.
 */
export function parseYoutubeId(input: string): string | null {
  const v = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(v)) return v;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else {
      const m = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
      id = m?.[1] ?? null;
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

// ---------------------------------------------------------------------------
// Conquistas
// ---------------------------------------------------------------------------

export type AchievementCriterion =
  "training_completed" | "campaigns_joined" | "campaigns_validated" | "detections_validated" | "xp_total" | "manual";

export const CRITERION_LABELS: Record<AchievementCriterion, string> = {
  training_completed: "Vídeos de treinamento concluídos",
  campaigns_joined: "Campanhas em que participou (inscrição aceita)",
  campaigns_validated: "Campanhas com participação ativa validada",
  detections_validated: "Detecções preliminares validadas pela coordenação",
  xp_total: "XP acumulado",
  manual: "Concedida pela coordenação",
};

export interface MemberStats {
  trainingCompleted: number;
  campaignsJoined: number;
  campaignsValidated: number;
  detectionsValidated: number;
  xpTotal: number;
}

export function statFor(stats: MemberStats, criterion: AchievementCriterion): number | null {
  switch (criterion) {
    case "training_completed":
      return stats.trainingCompleted;
    case "campaigns_joined":
      return stats.campaignsJoined;
    case "campaigns_validated":
      return stats.campaignsValidated;
    case "detections_validated":
      return stats.detectionsValidated;
    case "xp_total":
      return stats.xpTotal;
    case "manual":
      return null;
  }
}

/** Conquistas automáticas que os números já alcançam (as manuais nunca entram aqui). */
export function unlockedAchievementIds(
  stats: MemberStats,
  achievements: readonly { id: string; criterion: AchievementCriterion; threshold: number; active: boolean }[],
): string[] {
  return achievements
    .filter((a) => a.active && a.criterion !== "manual")
    .filter((a) => (statFor(stats, a.criterion) ?? 0) >= a.threshold)
    .map((a) => a.id);
}

/** Nome mostrado no ranking: menores e quem preferiu não aparecer ficam reservados. */
export function rankingName(p: { displayName: string; isMinor: boolean; showInRanking: boolean }): string | null {
  if (p.isMinor || !p.showInRanking) return null;
  return p.displayName;
}
