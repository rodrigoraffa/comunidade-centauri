import { describe, expect, it } from "vitest";
import { isPublicPath } from "./public-paths";

describe("isPublicPath (D-035, D-040)", () => {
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
    "/planos",
    "/cadastrar-organizacao",
    "/sobre",
    "/organizacoes",
    "/o/clube-x",
    "/o/clube-x/logo",
    "/cursos",
    "/cursos/oficina-de-telescopios",
    "/blog",
    "/biblioteca",
    "/biblioteca/algum-material",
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
    "/biblioteca/novo",
    "/biblioteca/meus",
    "/biblioteca/recursos",
    "/biblioteca/arquivo/123",
    "/biblioteca/algum-material/editar",
    "/makers",
    "/organizacoes/minhas",
    "/organizacoes/nova",
    "/cadastrar-organizacao/formulario/abc",
    "/admin/organizacoes/solicitacoes",
    "/o/clube-x/gerenciar",
    "/u/123",
    "/podcast",
    "/conteudos",
    "/cursos/x/y",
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
