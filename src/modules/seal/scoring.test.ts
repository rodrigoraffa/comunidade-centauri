import { describe, expect, it } from "vitest";
import { consolidate, levelFor, needsTiebreak, reviewTotal, type Score } from "./index";

const criteria = [
  { id: "a", points: 10, mandatory: true },
  { id: "b", points: 20, mandatory: false },
  { id: "c", points: 70, mandatory: false },
];
const levels = [
  { name: "Bronze", minScore: 50 },
  { name: "Prata", minScore: 70 },
  { name: "Ouro", minScore: 85 },
];
const s = (a: Score, b: Score, c: Score) => ({ a, b, c });

describe("pontuação do Selo", () => {
  it("parcial vale metade, pleno vale tudo", () => {
    expect(reviewTotal(criteria, s(2, 2, 2))).toBe(100);
    expect(reviewTotal(criteria, s(1, 1, 1))).toBe(50);
    expect(reviewTotal(criteria, s(2, 0, 1))).toBe(45);
  });

  it("nível é o mais alto alcançado", () => {
    expect(levelFor(levels, 49.5)).toBeNull();
    expect(levelFor(levels, 50)).toBe("Bronze");
    expect(levelFor(levels, 84.99)).toBe("Prata");
    expect(levelFor(levels, 100)).toBe("Ouro");
  });

  it("média de dois avaliadores", () => {
    const r = consolidate(criteria, levels, [
      { scores: s(2, 2, 2), total: 100 },
      { scores: s(2, 2, 1), total: 65 },
    ]);
    expect(r).toMatchObject({ score: 82.5, level: "Prata", failedMandatory: false, used: 2 });
  });

  it("com desempate, valem as duas notas mais próximas", () => {
    const r = consolidate(criteria, levels, [
      { scores: s(2, 2, 2), total: 100 },
      { scores: s(2, 0, 1), total: 45 },
      { scores: s(2, 2, 2), total: 95 },
    ]);
    expect(r.score).toBe(97.5);
    expect(r.level).toBe("Ouro");
  });

  it("obrigatório zerado impede o Selo mesmo com pontuação alta", () => {
    const r = consolidate(criteria, levels, [
      { scores: s(0, 2, 2), total: 90 },
      { scores: s(0, 2, 2), total: 90 },
    ]);
    expect(r).toMatchObject({ level: null, failedMandatory: true });
  });

  it("desempate quando a diferença passa do limite", () => {
    expect(needsTiebreak([80, 64], 15)).toBe(true);
    expect(needsTiebreak([80, 65], 15)).toBe(false);
    expect(needsTiebreak([80], 15)).toBe(false);
  });
});
