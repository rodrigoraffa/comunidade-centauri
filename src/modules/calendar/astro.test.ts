import { describe, expect, it } from "vitest";
import { compass, localMidnight, localParts, monthEvents, skyToday, tzOffsetMinutes } from "./astro";
import { cityByIbge, customLocation, DEFAULT_CITY } from "./cities";

const sp = DEFAULT_CITY;

describe("calendário astronômico", () => {
  it("fuso e meia-noite local", () => {
    expect(tzOffsetMinutes("America/Sao_Paulo", new Date("2026-12-07T12:00:00Z"))).toBe(-180);
    expect(tzOffsetMinutes("America/Rio_Branco", new Date("2026-12-07T12:00:00Z"))).toBe(-300);
    expect(localMidnight(2026, 12, 1, "America/Sao_Paulo").toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(localParts(new Date("2026-12-07T02:00:00Z"), "America/Sao_Paulo")).toEqual({
      year: 2026,
      month: 12,
      day: 6,
    });
  });

  it("dezembro de 2026: quatro fases, solstício de verão, Geminídeas", () => {
    const ev = monthEvents(2026, 12, sp);
    expect(ev.filter((e) => e.kind === "moon_phase").length).toBeGreaterThanOrEqual(4);
    const solstice = ev.find((e) => e.kind === "season");
    expect(solstice?.title).toBe("Solstício de dezembro");
    expect(localParts(solstice!.time, sp.timeZone).day).toBe(21);
    expect(ev.some((e) => e.kind === "meteor_shower" && e.title.includes("Geminídeas"))).toBe(true);
    // Ordenados e todos dentro do mês local.
    for (let i = 1; i < ev.length; i++) expect(ev[i]!.time.getTime()).toBeGreaterThanOrEqual(ev[i - 1]!.time.getTime());
    for (const e of ev) expect(localParts(e.time, sp.timeZone).month).toBe(12);
  });

  it("eclipse lunar total de 3 de março de 2026", () => {
    const ev = monthEvents(2026, 3, sp);
    const eclipse = ev.find((e) => e.kind === "lunar_eclipse");
    expect(eclipse?.title).toBe("Eclipse lunar total");
    expect(localParts(eclipse!.time, sp.timeZone)).toMatchObject({ month: 3, day: 3 });
    expect(typeof eclipse?.visibleHere).toBe("boolean");
  });

  it("céu de hoje: nascer e pôr do Sol no mesmo dia, fração iluminada válida", () => {
    const sky = skyToday(sp, new Date("2026-12-07T15:00:00Z"));
    expect(sky.sun.rise).not.toBeNull();
    expect(sky.sun.set!.getTime()).toBeGreaterThan(sky.sun.rise!.getTime());
    expect(sky.moonIlluminated).toBeGreaterThanOrEqual(0);
    expect(sky.moonIlluminated).toBeLessThanOrEqual(100);
  });

  it("cidades e local manual", () => {
    expect(cityByIbge("4314902")?.name).toBe("Porto Alegre");
    expect(cityByIbge("0000000")).toBeNull();
    expect(customLocation(-23.5, -46.6)?.lat).toBe(-23.5);
    expect(customLocation(100, 0)).toBeNull();
    expect(compass(0)).toBe("norte");
    expect(compass(270)).toBe("oeste");
  });
});
