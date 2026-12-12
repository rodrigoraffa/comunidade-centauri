import { describe, expect, it } from "vitest";
import { paymentProviderFor } from "./index";

describe("paymentProviderFor (D-042: sem cobrança no site)", () => {
  it("contratação desligada em todos os ambientes, mesmo com PAYMENTS_PROVIDER=simulated", () => {
    const before = process.env.PAYMENTS_PROVIDER;
    process.env.PAYMENTS_PROVIDER = "simulated";
    try {
      expect(paymentProviderFor()).toBeNull();
    } finally {
      if (before === undefined) delete process.env.PAYMENTS_PROVIDER;
      else process.env.PAYMENTS_PROVIDER = before;
    }
  });
});
