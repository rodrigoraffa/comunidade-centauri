import { describe, expect, it } from "vitest";
import { ValidationError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { answersSchema, buildReport, RULES_VERSION, type AnswersInput } from "./engine";

const base: AnswersInput = {
  title: "Clube de Astronomia",
  institutionType: "public_school",
  ageRange: "10_14",
  schoolLevel: "fundamental_2",
  areas: ["astronomy"],
  participants: "11_25",
  resources: [],
  infrastructure: ["classroom", "outdoor"],
  teacherAvailability: "2_4h",
  goals: ["outreach"],
  olympiads: "some",
  practical: "high",
  experience: "none",
};
const report = (over: Partial<AnswersInput> = {}) => buildReport(parseInput(answersSchema, { ...base, ...over }));
const titles = (r: ReturnType<typeof report>) => r.activities.map((a) => a.title);

describe("assistente: validação das respostas", () => {
  it("exige pelo menos uma área e um objetivo, e no máximo 3", () => {
    expect(() => parseInput(answersSchema, { ...base, areas: [] })).toThrow(ValidationError);
    expect(() => parseInput(answersSchema, { ...base, goals: [] })).toThrow(ValidationError);
    expect(() => parseInput(answersSchema, { ...base, areas: ["astronomy", "physics", "math", "biology"] })).toThrow(
      ValidationError,
    );
  });
  it("recusa opções inventadas", () => {
    expect(() => parseInput(answersSchema, { ...base, institutionType: "nasa" })).toThrow(ValidationError);
    expect(() => parseInput(answersSchema, { ...base, resources: ["foguete-real"] })).toThrow(ValidationError);
  });
});

describe("assistente: relatório segue as respostas", () => {
  it("registra a versão das regras e tem todas as seções", () => {
    const r = report();
    expect(r.rulesVersion).toBe(RULES_VERSION);
    expect(r.activities.length).toBeGreaterThan(0);
    expect(r.projects.length).toBeGreaterThan(0);
    expect(r.schedule).toHaveLength(4);
    expect(r.plan.map((p) => p.title)).toHaveLength(4);
  });

  it("sem telescópio nem binóculos não sugere observação com telescópio; com telescópio, sugere", () => {
    expect(titles(report())).not.toContain("Sessão de observação com telescópio");
    expect(titles(report({ resources: ["telescope"] }))).toContain("Sessão de observação com telescópio");
    expect(report().diagnosis.attention.join(" ")).toMatch(/Sem telescópio/);
  });

  it("respeita a idade mínima das atividades", () => {
    const kids = report({ ageRange: "under_10", schoolLevel: "fundamental_1", areas: ["rocketry", "physics"] });
    expect(titles(kids)).not.toContain("Foguetes de garrafa PET");
    const teens = report({ ageRange: "15_17", schoolLevel: "medio", areas: ["rocketry", "physics"] });
    expect(titles(teens)).toContain("Foguetes de garrafa PET");
  });

  it("sem professor: diagnóstico 'Começando', encontros quinzenais e primeiro passo é achar o responsável", () => {
    const r = report({ teacherAvailability: "none" });
    expect(r.diagnosis.readiness).toBe("starting");
    expect(r.meeting.frequency).toBe("Quinzenal");
    expect(r.plan[0]!.steps[0]).toMatch(/professor ou adulto responsável/);
  });

  it("grupo experiente com recursos: 'Pronto para ampliar' e projetos avançados", () => {
    const r = report({
      experience: "experienced",
      teacherAvailability: "over_4h",
      ageRange: "15_17",
      schoolLevel: "medio",
      areas: ["robotics", "environment"],
      resources: ["computers", "internet", "maker_kit", "lab_materials"],
      infrastructure: ["lab", "outdoor", "maker_space"],
      goals: ["research"],
    });
    expect(r.diagnosis.readiness).toBe("expanding");
    expect(r.projects.map((p) => p.title)).toContain("Estação meteorológica do clube");
  });

  it("muitos participantes pedem equipes com monitores; olimpíadas entram no plano", () => {
    const r = report({ participants: "over_50", olympiads: "high" });
    expect(r.organization.join(" ")).toMatch(/monitor/);
    expect(r.plan[2]!.steps.join(" ")).toMatch(/olimpíada/);
    expect(r.materialQuery.categories).toContain("olimpiadas-cientificas");
  });

  it("escola recebe orientação para a direção; grupo independente não", () => {
    expect(report().organization[0]).toMatch(/direção/);
    expect(report({ institutionType: "independent_group" }).organization[0]).toMatch(/adulto responsável/);
  });

  it("áreas diferentes geram atividades diferentes (nada genérico)", () => {
    const astro = titles(report());
    const chem = titles(report({ areas: ["chemistry"], resources: ["lab_materials"], infrastructure: ["lab"] }));
    expect(astro).not.toEqual(chem);
    expect(chem).toContain("Experimentos de química do cotidiano");
  });

  it("cada atividade explica por que foi escolhida", () => {
    for (const a of report({ resources: ["telescope"] }).activities) expect(a.reason).toMatch(/^Escolhida porque /);
  });

  it("materiais pedem as categorias das áreas e o nível escolar", () => {
    const r = report({ areas: ["astronomy", "math"] });
    expect(r.materialQuery.categories).toEqual(
      expect.arrayContaining(["astronomia", "matematica", "apoio-para-clubes"]),
    );
    expect(r.materialQuery.level).toBe("fundamental");
  });
});
