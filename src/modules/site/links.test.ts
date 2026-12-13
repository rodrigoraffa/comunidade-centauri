import { describe, expect, it } from "vitest";
import { CLUB_LINK_GROUPS, isThumbnail, linkDomain } from "./links";

describe("página de links do Clube (D-050)", () => {
  const all = CLUB_LINK_GROUPS.flatMap((g) => g.links);

  it("todo link é https ou interno", () => {
    for (const l of all) expect(l.href).toMatch(/^(https:\/\/|\/)/);
  });

  it("toda imagem é https ou de public/", () => {
    for (const l of all) if (l.image) expect(l.image).toMatch(/^(https:\/\/|\/)/);
  });

  it("grupos com id único e títulos únicos dentro do grupo", () => {
    const ids = CLUB_LINK_GROUPS.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of CLUB_LINK_GROUPS) {
      const titles = g.links.map((l) => l.title);
      expect(new Set(titles).size).toBe(titles.length);
      expect(g.links.length).toBeGreaterThan(0);
    }
  });

  it("toda imagem tem tamanho, e logos quadrados viram miniatura", () => {
    for (const l of all) if (l.image) expect(l.imageSize).toBeDefined();
    expect(isThumbnail({ imageSize: [1080, 1080] })).toBe(true);
    expect(isThumbnail({ imageSize: [1280, 720] })).toBe(false);
    expect(isThumbnail({})).toBe(false);
  });

  it("resume o destino para o formato só texto", () => {
    expect(linkDomain("https://www.instagram.com/clubecentauri")).toBe("instagram.com");
    expect(linkDomain("/suporte")).toBe("Comunidade Centauri · /suporte");
  });
});
