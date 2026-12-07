/**
 * Regras puras da Política de moderação (aprovada em 07/12/2026, D-014).
 * Sem banco: testáveis isoladamente.
 */

export const REPORT_REASON_LABELS = {
  minor_risk: "Risco a criança ou adolescente",
  threat: "Ameaça ou violência",
  personal_data: "Exposição de dados pessoais",
  harassment: "Ofensa, assédio ou discriminação",
  inappropriate: "Conteúdo sexual, violento ou de autolesão",
  misinformation: "Desinformação deliberada",
  copyright: "Violação de direitos autorais",
  spam: "Spam, propaganda ou fora do tema",
  other: "Outro motivo",
} as const;

export type ReportReason = keyof typeof REPORT_REASON_LABELS;
export type ReportPriority = "urgent" | "high" | "normal";

/** Motivos urgentes: o conteúdo sai do ar na hora e a análise tem 24 horas. */
export const URGENT_REASONS: readonly ReportReason[] = ["minor_risk", "threat", "personal_data"];
const HIGH_REASONS: readonly ReportReason[] = ["harassment", "inappropriate", "misinformation", "copyright"];

/** Número de denúncias de pessoas diferentes que oculta o conteúdo até a análise. */
export const AUTO_HIDE_THRESHOLD = 3;
/** Limite de denúncias por pessoa por hora (antiabuso). */
export const REPORTS_PER_HOUR = 20;
/** Suspensão de publicar (nível 3). */
export const SUSPENSION_DAYS = 7;
/** Advertências deixam de contar depois deste prazo. */
export const WARNING_VALIDITY_MONTHS = 12;
/** Prazo para recorrer de uma medida. */
export const APPEAL_DAYS = 15;

export function priorityFor(reason: ReportReason): ReportPriority {
  if (URGENT_REASONS.includes(reason)) return "urgent";
  if (HIGH_REASONS.includes(reason)) return "high";
  return "normal";
}

/** Soma dias úteis (segunda a sexta), mantendo a hora. Feriados não são considerados. */
export function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(from.getTime());
  let added = 0;
  while (added < days) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) added++;
  }
  return d;
}

/** Prazo de análise: urgente 24 h; grave 48 h; demais 5 dias úteis. */
export function dueDateFor(priority: ReportPriority, from: Date = new Date()): Date {
  if (priority === "urgent") return new Date(from.getTime() + 24 * 3_600_000);
  if (priority === "high") return new Date(from.getTime() + 48 * 3_600_000);
  return addBusinessDays(from, 5);
}

/** Oculta na hora? Sim para motivos urgentes ou ao atingir o limite de denúncias distintas. */
export function shouldAutoHide(reason: ReportReason, distinctOpenReporters: number): boolean {
  return URGENT_REASONS.includes(reason) || distinctOpenReporters >= AUTO_HIDE_THRESHOLD;
}

export type SanctionStep = "orientation" | "warning" | "suspension" | "block";

/**
 * Próximo degrau da gradação (política, seção Sanções), a partir das medidas
 * válidas já aplicadas à pessoa: 1ª ocultação = orientação; 2ª = advertência
 * formal; 3ª = suspensão de 7 dias; depois, proposta de bloqueio.
 * Casos graves podem pular degraus por decisão da moderação.
 */
export function suggestedSanction(history: { hides: number; warnings: number; suspensions: number }): SanctionStep {
  if (history.suspensions > 0) return "block";
  if (history.warnings > 0) return "suspension";
  if (history.hides > 0) return "warning";
  return "orientation";
}

export function addMonths(from: Date, months: number): Date {
  const d = new Date(from.getTime());
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}
