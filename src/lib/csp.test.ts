import { describe, expect, it } from "vitest";
import { buildCsp, newNonce, storageOriginFrom } from "./csp";

describe("CSP", () => {
  it("libera só scripts com o nonce da requisição", () => {
    const csp = buildCsp({ nonce: "abc", isDev: false, storageOrigin: "https://x.supabase.co" });
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("connect-src 'self' https://x.supabase.co");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("gera nonces diferentes a cada chamada", () => {
    const a = newNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(newNonce()).not.toBe(a);
  });

  it("ignora URL inválida do armazenamento", () => {
    expect(storageOriginFrom("não é url")).toBe("");
    expect(storageOriginFrom("https://a.supabase.co/x")).toBe("https://a.supabase.co");
  });
});
