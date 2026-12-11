/**
 * Páginas abertas a quem não entrou na conta (D-035).
 *
 * Decisão do Rodrigo em 2026-12-10: só o calendário astronômico e a passagem
 * da ISS ficam abertos. Também ficam abertos o início (porta de entrada), as
 * telas de entrar/criar conta, os textos legais que a pessoa precisa ler antes
 * de se cadastrar e as rotas técnicas que fazem a própria verificação
 * (confirmação de e-mail e tarefas agendadas).
 *
 * Todo o resto exige sessão: o proxy (src/proxy.ts) manda quem não entrou
 * para /entrar e volta para a página pedida depois do login.
 */
const PUBLIC_EXACT = new Set([
  "/",
  "/calendario",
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
  // Membro Apoiador (D-039/D-040): quem acabou de assinar no Instagram chega aqui sem conta.
  "/apoiador",
  "/apoiador/entrar",
]);

/** Prefixos de rotas técnicas com verificação própria. */
const PUBLIC_PREFIXES = ["/auth/", "/api/"];

export function isPublicPath(pathname: string): boolean {
  const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (PUBLIC_EXACT.has(path)) return true;
  return PUBLIC_PREFIXES.some((prefix) => path.startsWith(prefix));
}
