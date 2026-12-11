import { describe, expect, it } from "vitest";
import { paymentProviderFor } from "./index";

describe("paymentProviderFor", () => {
  it("sem variável, contratação desligada", () => {
    expect(paymentProviderFor(undefined)).toBeNull();
  });
  it("simulador funciona em desenvolvimento e em prévias", () => {
    expect(paymentProviderFor("simulated")?.id).toBe("simulated");
    expect(paymentProviderFor("simulated", "preview")?.id).toBe("simulated");
  });
  it("simulador nunca vale em produção (D-039)", () => {
    expect(paymentProviderFor("simulated", "production")).toBeNull();
  });
});
