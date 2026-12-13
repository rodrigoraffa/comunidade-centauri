/**
 * Texto para a busca: minúsculas e sem acentos, para "orbita" achar "Órbita" e "ceu" achar "Céu".
 * O banco faz a mesma conversão com `translate(lower(...))` (FOLD_FROM/FOLD_TO), sem extensão nova.
 */
export const FOLD_FROM = "áàâãäåéèêëíìîïóòôõöúùûüçñý";
export const FOLD_TO = "aaaaaaeeeeiiiiooooouuuucny";

export const MIN_QUERY = 2;
export const MAX_QUERY = 80;

export function fold(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
}

/** Palavras da busca (até 5), já sem acentos. Vazio quando a busca é curta demais. */
export function queryTerms(q: string): string[] {
  const clean = fold(q.slice(0, MAX_QUERY)).replace(/[^\p{L}\p{N}\s-]/gu, " ");
  if (clean.replace(/\s/g, "").length < MIN_QUERY) return [];
  return [...new Set(clean.split(/\s+/).filter(Boolean))].slice(0, 5);
}

/** `%`, `_` e `\` viram texto comum dentro do LIKE. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Nota de relevância de um texto local (páginas do site): 0 = não serve.
 * Todas as palavras precisam aparecer no título ou nas palavras-chave; o título pesa mais,
 * e começar pela palavra pesa mais ainda.
 */
export function scoreText(terms: readonly string[], title: string, extra: string): number {
  if (terms.length === 0) return 0;
  const t = fold(title);
  const e = fold(extra);
  let score = 0;
  for (const term of terms) {
    if (t.startsWith(term) || t.includes(` ${term}`)) score += 3;
    else if (t.includes(term)) score += 2;
    else if (e.includes(term)) score += 1;
    else return 0;
  }
  return score;
}
