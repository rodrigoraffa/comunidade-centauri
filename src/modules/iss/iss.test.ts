import * as A from "astronomy-engine";
import { describe, expect, it, vi } from "vitest";
import { downloadIssTle } from "@/adapters/orbits/celestrak";
import { compassPoint, MIN_ELEVATION, parseTle, predictVisiblePasses, sunAltitude, tleAgeDays } from "./index";

// TLE real da ISS (5 jun. 2019), usado no README do satellite.js.
const TEXT = `ISS (ZARYA)
1 25544U 98067A   19156.50900463  .00003075  00000-0  59442-4 0  9992
2 25544  51.6433  59.2583 0008217  16.4489 347.6017 15.51174618173442
`;
const sp = { lat: -23.55, lon: -46.63 };

describe("TLE da ISS", () => {
  it("lê nome, linhas e época", () => {
    const tle = parseTle(TEXT)!;
    expect(tle.name).toBe("ISS (ZARYA)");
    expect(tle.epoch).toBe("2019-06-05T12:12:58.000Z");
    expect(tleAgeDays(tle.epoch, new Date("2019-06-08T12:12:58Z"))).toBeCloseTo(3);
  });

  it("aceita só duas linhas, sem nome", () => {
    expect(parseTle(TEXT.split("\n").slice(1).join("\n"))?.name).toBe("ISS");
  });

  it("recusa dígito verificador errado, outro satélite e lixo", () => {
    expect(parseTle(TEXT.replace("0  9992", "0  9993"))).toBeNull();
    expect(parseTle(TEXT, 20580)).toBeNull();
    expect(parseTle("<html>erro</html>")).toBeNull();
    expect(parseTle("")).toBeNull();
  });
});

describe("passagens visíveis", () => {
  const tle = parseTle(TEXT)!;
  const from = new Date("2019-06-05T12:00:00Z");
  const passes = predictVisiblePasses(tle, sp, from, 10);

  it("altura do Sol bate com o Astronomy Engine (±0,1°)", () => {
    const observer = new A.Observer(sp.lat, sp.lon, 0);
    for (const iso of ["2019-06-05T21:00:00Z", "2026-12-09T08:00:00Z", "2026-12-09T22:30:00Z"]) {
      const d = new Date(iso);
      const eq = A.Equator(A.Body.Sun, d, observer, true, true);
      expect(sunAltitude(sp, d)).toBeCloseTo(A.Horizon(d, observer, eq.ra, eq.dec).altitude, 1);
    }
  });

  it("encontra passagens em São Paulo, todas coerentes", () => {
    expect(passes.length).toBeGreaterThan(0);
    for (const p of passes) {
      expect(p.start.time.getTime()).toBeGreaterThanOrEqual(from.getTime());
      expect(p.start.time < p.max.time || p.start.time.getTime() === p.max.time.getTime()).toBe(true);
      expect(p.max.time <= p.end.time).toBe(true);
      expect(p.durationSeconds).toBeGreaterThanOrEqual(60);
      expect(p.durationSeconds).toBeLessThanOrEqual(12 * 60);
      expect(p.max.elevation).toBeGreaterThanOrEqual(p.start.elevation);
      expect(p.max.elevation).toBeGreaterThanOrEqual(p.end.elevation);
      expect(p.start.elevation).toBeGreaterThanOrEqual(MIN_ELEVATION);
      expect(p.magnitude).toBeLessThan(1);
      expect(p.magnitude).toBeGreaterThan(-5);
    }
  });

  it("todas acontecem com o céu escuro (Sol abaixo de −6°)", () => {
    for (const p of passes) {
      for (const t of [p.start.time, p.max.time, p.end.time]) expect(sunAltitude(sp, t)).toBeLessThan(-6);
    }
  });

  it("junho de 2019 em São Paulo: passagens de madrugada (inverno)", () => {
    // Referência independente: em 13 e 15/06/2019 a ISS passou pela manhã, antes do nascer do Sol.
    const hours = passes.map((p) =>
      Number(p.start.time.toLocaleString("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false })),
    );
    for (const h of hours) expect(h).toBeLessThan(7);
  });

  it("trajeto para o mapa: perto do observador, contínuo e com o trecho visível marcado", () => {
    for (const p of passes) {
      expect(p.track.length).toBeGreaterThan(10);
      const vis = p.track.filter((t) => t.visible);
      expect(vis[0]!.time.getTime()).toBe(p.start.time.getTime());
      expect(vis[vis.length - 1]!.time.getTime()).toBe(p.end.time.getTime());
      for (let i = 1; i < p.track.length; i++) {
        const a = p.track[i - 1]!;
        const b = p.track[i]!;
        expect(b.time > a.time).toBe(true);
        // ~7,7 km/s: em até 10 s anda menos de 1°; sem saltos no antimeridiano.
        expect(Math.hypot(b.lat - a.lat, b.lon - a.lon)).toBeLessThan(1.5);
      }
      // Acima do horizonte, a ISS está a no máximo ~2.300 km (≈ 21°) do observador.
      for (const t of p.track)
        expect(Math.hypot(t.lat - sp.lat, (t.lon - sp.lon) * Math.cos((sp.lat * Math.PI) / 180))).toBeLessThan(25);
      expect(Math.abs(p.max.lat - sp.lat)).toBeLessThan(25);
    }
  });

  it("no Pacífico a longitude do trajeto não salta de +180 para −180", () => {
    const fiji = { lat: -17.7, lon: 178.4 };
    const ps = predictVisiblePasses(tle, fiji, from, 10);
    for (const p of ps) for (const t of p.track) expect(Math.abs(t.lon - fiji.lon)).toBeLessThan(40);
  });

  it("ordenadas no tempo e sem repetir", () => {
    for (let i = 1; i < passes.length; i++) {
      expect(passes[i]!.start.time.getTime()).toBeGreaterThan(passes[i - 1]!.end.time.getTime());
    }
  });

  it("perto dos polos a ISS (inclinação 51,6°) nunca é vista", () => {
    expect(predictVisiblePasses(tle, { lat: -85, lon: 0 }, from, 3)).toEqual([]);
  });
});

describe("direções", () => {
  it("16 pontos em português", () => {
    expect(compassPoint(0)).toBe("N");
    expect(compassPoint(90)).toBe("L");
    expect(compassPoint(225)).toBe("SO");
    expect(compassPoint(270)).toBe("O");
    expect(compassPoint(359)).toBe("N");
    expect(compassPoint(-90)).toBe("O");
  });
});

describe("CelesTrak", () => {
  it("baixa e valida o TLE", async () => {
    const fetcher = vi.fn(async () => new Response(TEXT, { status: 200 }));
    const tle = await downloadIssTle(fetcher as unknown as typeof fetch);
    expect(tle.line1.startsWith("1 25544U")).toBe(true);
    expect(String((fetcher.mock.calls[0] as unknown[])[0])).toContain("celestrak.org");
  });

  it("erro do servidor ou resposta inválida viram exceção", async () => {
    const bad = vi.fn(async () => new Response("nope", { status: 503 }));
    await expect(downloadIssTle(bad as unknown as typeof fetch)).rejects.toThrow("503");
    const junk = vi.fn(async () => new Response("No GP data found", { status: 200 }));
    await expect(downloadIssTle(junk as unknown as typeof fetch)).rejects.toThrow("TLE");
  });
});
