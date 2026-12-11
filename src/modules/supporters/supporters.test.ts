import { describe, expect, it } from "vitest";
import { instagramUsername, newVerificationCode, supporterPeriod, SUPPORTER_GRACE_DAYS } from "./index";

describe("@ do Instagram", () => {
  it.each([
    ["@Fulana.Ciencia", "fulana.ciencia"],
    ["  clube_centauri ", "clube_centauri"],
    ["https://www.instagram.com/clube.centauri/", "clube.centauri"],
    ["instagram.com/x", "instagram.com"],
  ])("normaliza %s", (input, out) => {
    const r = instagramUsername.safeParse(input);
    // "instagram.com/x" sem https não é link: vira o texto antes da barra, que é um @ válido.
    expect(r.success && r.data).toBe(out);
  });

  it.each(["", "@", "com espaço", "acentuação", "a".repeat(31), "nome!"])("recusa %j", (input) => {
    expect(instagramUsername.safeParse(input).success).toBe(false);
  });
});

describe("código de verificação", () => {
  it("tem o formato CENT-XXXX sem caracteres confundíveis", () => {
    for (let i = 0; i < 200; i++) expect(newVerificationCode()).toMatch(/^CENT-[A-HJ-NP-Z2-9]{4}$/);
  });
});

describe("período do apoiador", () => {
  it("revisão em 1 mês e fim 7 dias depois", () => {
    const from = new Date("2026-12-11T12:00:00Z");
    const { reviewDueAt, endsAt } = supporterPeriod(from);
    expect(reviewDueAt.toISOString()).toBe("2027-01-11T12:00:00.000Z");
    expect(endsAt.getTime() - reviewDueAt.getTime()).toBe(SUPPORTER_GRACE_DAYS * 86_400_000);
  });
});
