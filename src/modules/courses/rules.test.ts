import { describe, expect, it } from "vitest";
import {
  attendancePct,
  CODE_PATTERN,
  generateValidationCode,
  normalizeCode,
  offeringSlug,
  parseLocalDateTime,
  priceFor,
  toLocalInput,
} from "./index";

describe("cursos e eventos: regras", () => {
  it("preço de filiado só vale para quem tem filiação ativa e quando é menor", () => {
    expect(priceFor({ priceCents: 10000, affiliatePriceCents: 5000 }, true)).toEqual({ cents: 5000, affiliate: true });
    expect(priceFor({ priceCents: 10000, affiliatePriceCents: 5000 }, false)).toEqual({
      cents: 10000,
      affiliate: false,
    });
    expect(priceFor({ priceCents: 10000, affiliatePriceCents: null }, true)).toEqual({
      cents: 10000,
      affiliate: false,
    });
    expect(priceFor({ priceCents: 10000, affiliatePriceCents: 0 }, true)).toEqual({ cents: 0, affiliate: true });
  });

  it("frequência", () => {
    expect(attendancePct(3, 4)).toBe(75);
    expect(attendancePct(0, 0)).toBe(100);
    expect(attendancePct(2, 3)).toBe(67);
  });

  it("códigos de validação: formato, sem caracteres ambíguos, normalização", () => {
    for (let i = 0; i < 200; i++) expect(generateValidationCode()).toMatch(CODE_PATTERN);
    expect(normalizeCode("k7qm 2rxd 9hpa")).toBe("K7QM-2RXD-9HPA");
    expect(normalizeCode("K7QM-2RXD-9HP")).toBeNull();
    expect(normalizeCode("O0I1-AAAA-BBBB")).toBeNull();
  });

  it("data e hora no horário de Brasília", () => {
    const d = parseLocalDateTime("2026-12-20T19:30")!;
    expect(d.toISOString()).toBe("2026-12-20T22:30:00.000Z");
    expect(toLocalInput(d)).toBe("2026-12-20T19:30");
    expect(parseLocalDateTime("20/12/2026")).toBeNull();
  });

  it("endereço a partir do título", () => {
    expect(offeringSlug("Astronomia para Professores: Módulo 1")).toBe("astronomia-para-professores-modulo-1");
  });
});
