import { describe, expect, it } from "vitest";
import { categoryFor, nextCategory, scoreFromCounts, type ActivityCounts } from "./scoring";

const zero: ActivityCounts = {
  members: 0,
  forumPosts: 0,
  libraryMaterials: 0,
  makerProjects: 0,
  certificates: 0,
  wizardPlans: 0,
  hiddenContent: 0,
  affiliationActive: false,
  sealLevel: null,
};

describe("categorias gamificadas (D-037)", () => {
  it("clube novo é Nebulosa", () => {
    expect(scoreFromCounts(zero).points).toBe(0);
    expect(categoryFor(0)).toBe("Nebulosa");
  });

  it("aplica pontos e limites de cada atividade", () => {
    const { points, breakdown } = scoreFromCounts({
      ...zero,
      members: 100,
      forumPosts: 500,
      libraryMaterials: 20,
      makerProjects: 20,
      certificates: 50,
      wizardPlans: 3,
    });
    expect(breakdown).toMatchObject({
      members: 40,
      forumPosts: 60,
      libraryMaterials: 80,
      makerProjects: 90,
      certificates: 60,
      wizardPlans: 10,
    });
    expect(points).toBe(340);
    expect(categoryFor(points)).toBe("Gigante Azul");
  });

  it("filiação e Selo somam; nível desconhecido do Selo não pontua", () => {
    expect(scoreFromCounts({ ...zero, affiliationActive: true, sealLevel: "Ouro" }).points).toBe(150);
    expect(scoreFromCounts({ ...zero, sealLevel: "prata" }).breakdown.seal).toBe(70);
    expect(scoreFromCounts({ ...zero, sealLevel: "Diamante" }).breakdown.seal).toBe(0);
  });

  it("conteúdo ocultado desconta, sem ficar negativo", () => {
    expect(scoreFromCounts({ ...zero, members: 10, hiddenContent: 2 }).points).toBe(10);
    expect(scoreFromCounts({ ...zero, hiddenContent: 3 }).points).toBe(0);
  });

  it("limites das categorias e o que falta para a próxima", () => {
    expect([49, 50, 149, 150, 299, 300, 499, 500].map(categoryFor)).toEqual([
      "Nebulosa",
      "Protoestrela",
      "Protoestrela",
      "Estrela",
      "Estrela",
      "Gigante Azul",
      "Gigante Azul",
      "Supernova",
    ]);
    expect(nextCategory(120)).toEqual({ name: "Estrela", missing: 30 });
    expect(nextCategory(500)).toBeNull();
  });
});
