import { describe, expect, it } from "vitest";
import { cardEligible, pickCardOrganization } from "./member-card";

type Row = Parameters<typeof pickCardOrganization>[0][number];
const row = (id: string, type: Row["type"], extra: Partial<Row> = {}): Row => ({
  id,
  type,
  name: `Org ${id}`,
  slug: `org-${id}`,
  logoPath: null,
  orgStatus: "active",
  role: "member",
  status: "active",
  ...extra,
});

describe("carteirinha: organização mostrada (D-036)", () => {
  it("só participações e organizações ativas entram", () => {
    const rows = [
      row("a", "club", { status: "pending" }),
      row("b", "school", { orgStatus: "pending" }),
      row("c", "team"),
    ];
    expect(cardEligible(rows).map((r) => r.id)).toEqual(["c"]);
  });

  it("sem escolha, prefere clube a escola e grupo", () => {
    const rows = [row("e", "school"), row("g", "independent_group"), row("c", "club")];
    expect(pickCardOrganization(rows, null)?.id).toBe("c");
  });

  it("respeita a escolha enquanto a participação estiver ativa", () => {
    const rows = [row("c", "club"), row("e", "school")];
    expect(pickCardOrganization(rows, "e")?.id).toBe("e");
    const left = [row("c", "club"), row("e", "school", { status: "pending" })];
    expect(pickCardOrganization(left, "e")?.id).toBe("c");
  });

  it("sem organização ativa, fica vazia", () => {
    expect(pickCardOrganization([], null)).toBeNull();
  });
});
