/**
 * Regras das categorias gamificadas dos clubes (D-037), aprovadas pelo Rodrigo
 * em 10/12/2026 (proposta https://claude.ai/artifact/YSdcFPcfxJBdLJPibmqZ4H).
 * Funções puras: a contagem no banco fica em ./index.ts.
 */

export const CATEGORIES = [
  { name: "Nebulosa", minPoints: 0 },
  { name: "Protoestrela", minPoints: 50 },
  { name: "Estrela", minPoints: 150 },
  { name: "Gigante Azul", minPoints: 300 },
  { name: "Supernova", minPoints: 500 },
] as const;

export type CategoryName = (typeof CATEGORIES)[number]["name"];

/** Contagens dos últimos 12 meses (atividades de membros ativos do clube). */
export interface ActivityCounts {
  members: number;
  forumPosts: number;
  libraryMaterials: number;
  makerProjects: number;
  certificates: number;
  wizardPlans: number;
  hiddenContent: number;
  affiliationActive: boolean;
  /** Nível do Selo Centauri vigente (do clube ou da escola a que pertence), se houver. */
  sealLevel: string | null;
}

/** Pontos e limite por atividade. */
export const RULES = {
  members: { points: 2, cap: 40 },
  forumPosts: { points: 1, cap: 60 },
  libraryMaterials: { points: 10, cap: 80 },
  makerProjects: { points: 15, cap: 90 },
  certificates: { points: 5, cap: 60 },
  wizardPlans: { points: 10, cap: 10 },
  affiliation: { points: 50 },
  hiddenContent: { points: -5 },
} as const;

/** Pontos do Selo por nível (os nomes dos níveis vêm da versão de critérios aprovada). */
export const SEAL_POINTS: Record<string, number> = { bronze: 40, prata: 70, ouro: 100 };

export type Breakdown = Record<
  | "members"
  | "forumPosts"
  | "libraryMaterials"
  | "makerProjects"
  | "certificates"
  | "wizardPlans"
  | "affiliation"
  | "seal"
  | "hiddenContent",
  number
>;

const capped = (count: number, rule: { points: number; cap: number }) =>
  Math.min(Math.max(0, count) * rule.points, rule.cap);

export function scoreFromCounts(c: ActivityCounts): { points: number; breakdown: Breakdown } {
  const breakdown: Breakdown = {
    members: capped(c.members, RULES.members),
    forumPosts: capped(c.forumPosts, RULES.forumPosts),
    libraryMaterials: capped(c.libraryMaterials, RULES.libraryMaterials),
    makerProjects: capped(c.makerProjects, RULES.makerProjects),
    certificates: capped(c.certificates, RULES.certificates),
    wizardPlans: capped(c.wizardPlans, RULES.wizardPlans),
    affiliation: c.affiliationActive ? RULES.affiliation.points : 0,
    seal: c.sealLevel ? (SEAL_POINTS[c.sealLevel.trim().toLowerCase()] ?? 0) : 0,
    hiddenContent: Math.max(0, c.hiddenContent) * RULES.hiddenContent.points,
  };
  const total = Object.values(breakdown).reduce((a, b) => a + b, 0);
  return { points: Math.max(0, total), breakdown };
}

export function categoryFor(points: number): CategoryName {
  let current: CategoryName = CATEGORIES[0].name;
  for (const c of CATEGORIES) if (points >= c.minPoints) current = c.name;
  return current;
}

/** Próxima categoria e quantos pontos faltam (null na última). */
export function nextCategory(points: number): { name: CategoryName; missing: number } | null {
  const next = CATEGORIES.find((c) => c.minPoints > points);
  return next ? { name: next.name, missing: next.minPoints - points } : null;
}
