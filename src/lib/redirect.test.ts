import { describe, expect, it } from "vitest";
import { safeNextPath } from "./redirect";

describe("safeNextPath", () => {
  it("aceita caminhos internos", () => {
    expect(safeNextPath("/admin")).toBe("/admin");
    expect(safeNextPath("/conta?x=1")).toBe("/conta?x=1");
  });
  it("recusa destinos externos ou malformados", () => {
    for (const v of [
      "https://mal.example",
      "//mal.example",
      "/\\mal.example",
      "mal",
      "",
      null,
      undefined,
      42,
      "/a\nb",
    ]) {
      expect(safeNextPath(v)).toBe("/conta");
    }
  });
});
