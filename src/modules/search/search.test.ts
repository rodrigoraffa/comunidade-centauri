import { describe, expect, it } from "vitest";
import { SITE_PAGES, searchPages, visiblePages } from "./pages";
import { escapeLike, fold, queryTerms, scoreText } from "./text";

const guest = { loggedIn: false, admin: false, moderator: false };
const member = { loggedIn: true, admin: false, moderator: false };
const admin = { loggedIn: true, admin: true, moderator: true };

describe("texto da busca (D-049)", () => {
  it("ignora acentos e maiúsculas", () => {
    expect(fold("  Órbita  da LUA ")).toBe("orbita da lua");
    expect(fold("Céu, Ação, Pinguim")).toBe("ceu, acao, pinguim");
  });

  it("separa palavras, tira repetidas e exige 2 letras", () => {
    expect(queryTerms("a")).toEqual([]);
    expect(queryTerms("  ")).toEqual([]);
    expect(queryTerms("Defesa defesa Planetária")).toEqual(["defesa", "planetaria"]);
    expect(queryTerms("um dois tres quatro cinco seis")).toHaveLength(5);
  });

  it("símbolos não viram curinga", () => {
    expect(queryTerms("%_%")).toEqual([]);
    expect(escapeLike("50%_a\\b")).toBe("50\\%\\_a\\\\b");
  });

  it("título pesa mais que palavras-chave e todas as palavras precisam aparecer", () => {
    expect(scoreText(["lua"], "Fases da Lua", "")).toBeGreaterThan(scoreText(["lua"], "Calendário", "lua eclipse"));
    expect(scoreText(["lua", "marte"], "Fases da Lua", "")).toBe(0);
  });
});

describe("páginas na busca", () => {
  it("todas as páginas têm endereço interno único", () => {
    const hrefs = SITE_PAGES.map((p) => p.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const h of hrefs) expect(h.startsWith("/")).toBe(true);
  });

  it("visitante não vê páginas de administração nem moderação", () => {
    const hrefs = visiblePages(guest).map((p) => p.href);
    expect(hrefs).not.toContain("/admin");
    expect(hrefs).not.toContain("/moderacao");
    expect(hrefs).toContain("/entrar");
  });

  it("quem entrou não vê Entrar/Criar conta; administrador vê o painel", () => {
    expect(visiblePages(member).map((p) => p.href)).not.toContain("/entrar");
    expect(visiblePages(member).map((p) => p.href)).not.toContain("/admin");
    expect(visiblePages(admin).map((p) => p.href)).toContain("/admin");
  });

  it("acha por palavra-chave sem acento", () => {
    expect(searchPages(queryTerms("asteroide"), guest, 5).map((p) => p.href)).toContain("/defesa-planetaria");
    expect(searchPages(queryTerms("eclipse"), guest, 5)[0]?.href).toBe("/calendario");
    expect(searchPages(queryTerms("criar clube"), guest, 5)[0]?.href).toBe("/assistente");
    expect(searchPages(queryTerms("admin"), member, 5).map((p) => p.href)).not.toContain("/admin");
  });
});
