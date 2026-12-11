import { describe, expect, it } from "vitest";
import { entriesForAudience, monthInPreview, type CalendarEntry } from "./index";

describe("prévia do calendário para quem não é Membro Apoiador (D-040)", () => {
  const today = { year: 2026, month: 12 };
  it("abre o mês atual e o seguinte, inclusive na virada do ano", () => {
    expect(monthInPreview(today, 2026, 12)).toBe(true);
    expect(monthInPreview(today, 2027, 1)).toBe(true);
  });
  it("fecha meses passados e os mais distantes", () => {
    expect(monthInPreview(today, 2026, 11)).toBe(false);
    expect(monthInPreview(today, 2027, 2)).toBe(false);
    expect(monthInPreview(today, 2025, 12)).toBe(false);
  });
});

describe("eventos da comunidade no calendário (D-040)", () => {
  const base = { time: new Date("2026-12-20T22:00:00Z"), title: "x", scope: "local" } as unknown as CalendarEntry;
  const entries = [
    { ...base, id: "a", kind: "moon_phase", source: "astro" },
    { ...base, id: "c", kind: "curated", source: "curated", curatedKind: "community" },
    { ...base, id: "o", kind: "curated", source: "curated", curatedKind: "observation" },
  ] as CalendarEntry[];
  it("ficam só para quem tem o calendário completo", () => {
    expect(entriesForAudience(entries, true).map((e) => e.id)).toEqual(["a", "c", "o"]);
    expect(entriesForAudience(entries, false).map((e) => e.id)).toEqual(["a", "o"]);
  });
});
