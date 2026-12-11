import { describe, expect, it } from "vitest";
import { isPublicPath } from "./public-paths";

describe("isPublicPath (D-035)", () => {
  it.each([
    "/",
    "/calendario",
    "/calendario/",
    "/iss",
    "/entrar",
    "/entrar/verificacao",
    "/cadastrar",
    "/recuperar-senha",
    "/redefinir-senha",
    "/termos",
    "/privacidade",
    "/moderacao/politica",
    "/acesso-negado",
    "/apoiador",
    "/apoiador/entrar",
    "/auth/confirmar",
    "/api/cron/feeds",
  ])("deixa %s aberto sem login", (path) => {
    expect(isPublicPath(path)).toBe(true);
  });

  it.each([
    "/forum",
    "/forum/t/123",
    "/admin/apoiadores",
    "/apoiador/outra-coisa",
    "/biblioteca",
    "/biblioteca/algum-material",
    "/makers",
    "/organizacoes",
    "/o/clube-x",
    "/u/123",
    "/blog",
    "/podcast",
    "/cursos",
    "/certificados",
    "/certificados/ABC123",
    "/selo",
    "/selo/verificar",
    "/assistente",
    "/filiacao",
    "/suporte",
    "/moderacao",
    "/conta",
    "/admin",
    "/calendario-falso",
    "/issx",
    "/apix",
  ])("exige login em %s", (path) => {
    expect(isPublicPath(path)).toBe(false);
  });
});
