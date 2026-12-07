import { describe, expect, it } from "vitest";
import {
  addBusinessDays,
  addMonths,
  dueDateFor,
  priorityFor,
  shouldAutoHide,
  suggestedSanction,
} from "./rules";

describe("política de moderação — regras puras", () => {
  it("classifica prioridade pelo motivo", () => {
    expect(priorityFor("minor_risk")).toBe("urgent");
    expect(priorityFor("threat")).toBe("urgent");
    expect(priorityFor("personal_data")).toBe("urgent");
    expect(priorityFor("harassment")).toBe("high");
    expect(priorityFor("copyright")).toBe("high");
    expect(priorityFor("spam")).toBe("normal");
    expect(priorityFor("other")).toBe("normal");
  });

  it("prazos: 24 h, 48 h e 5 dias úteis", () => {
    const friday = new Date("2026-12-04T15:00:00Z");
    expect(dueDateFor("urgent", friday).toISOString()).toBe("2026-12-05T15:00:00.000Z");
    expect(dueDateFor("high", friday).toISOString()).toBe("2026-12-06T15:00:00.000Z");
    expect(dueDateFor("normal", friday).toISOString()).toBe("2026-12-11T15:00:00.000Z");
  });

  it("dias úteis pulam sábado e domingo", () => {
    const saturday = new Date("2026-12-05T10:00:00Z");
    expect(addBusinessDays(saturday, 1).toISOString()).toBe("2026-12-07T10:00:00.000Z");
    expect(addBusinessDays(saturday, 0).toISOString()).toBe(saturday.toISOString());
  });

  it("oculta na hora em motivo urgente ou com 3 denúncias distintas", () => {
    expect(shouldAutoHide("minor_risk", 1)).toBe(true);
    expect(shouldAutoHide("spam", 2)).toBe(false);
    expect(shouldAutoHide("spam", 3)).toBe(true);
  });

  it("gradação de sanções", () => {
    expect(suggestedSanction({ hides: 0, warnings: 0, suspensions: 0 })).toBe("orientation");
    expect(suggestedSanction({ hides: 1, warnings: 0, suspensions: 0 })).toBe("warning");
    expect(suggestedSanction({ hides: 2, warnings: 1, suspensions: 0 })).toBe("suspension");
    expect(suggestedSanction({ hides: 3, warnings: 1, suspensions: 1 })).toBe("block");
  });

  it("advertência vale 12 meses", () => {
    expect(addMonths(new Date("2026-12-07T00:00:00Z"), 12).toISOString()).toBe("2027-12-07T00:00:00.000Z");
  });
});
