import { describe, expect, it } from "vitest";
import { ageBandFor, ageOn, minorSignUpFieldsSchema } from "./index";

const on = (iso: string) => new Date(`${iso}T12:00:00Z`);

describe("faixas de idade (D-045)", () => {
  it("calcula a idade completa considerando o aniversário", () => {
    expect(ageOn("2014-06-15", on("2026-06-14"))).toBe(11);
    expect(ageOn("2014-06-15", on("2026-06-15"))).toBe(12);
  });

  it("criança é menor de 12 anos (ECA art. 2º); adolescente de 12 a 17", () => {
    expect(ageBandFor("2014-06-15", on("2026-06-14"))).toBe("child");
    expect(ageBandFor("2014-06-15", on("2026-06-15"))).toBe("teen");
    expect(ageBandFor("2008-12-13", on("2026-12-12"))).toBe("teen");
    expect(ageBandFor("2008-12-12", on("2026-12-12"))).toBe("adult");
  });

  it("29 de fevereiro faz aniversário em 1º de março nos anos comuns", () => {
    expect(ageOn("2012-02-29", on("2026-02-28"))).toBe(13);
    expect(ageOn("2012-02-29", on("2026-03-01"))).toBe(14);
  });

  it("cadastro de menor recusa maiores de 18, datas futuras e e-mail inválido", () => {
    const ok = minorSignUpFieldsSchema.safeParse({ birthDate: "2015-01-10", guardianEmail: "Mae@Exemplo.com" });
    expect(ok.success && ok.data.guardianEmail).toBe("mae@exemplo.com");
    expect(minorSignUpFieldsSchema.safeParse({ birthDate: "1990-01-10", guardianEmail: "a@b.co" }).success).toBe(false);
    expect(minorSignUpFieldsSchema.safeParse({ birthDate: "2999-01-10", guardianEmail: "a@b.co" }).success).toBe(false);
    expect(minorSignUpFieldsSchema.safeParse({ birthDate: "2015-01-10", guardianEmail: "x" }).success).toBe(false);
  });
});
