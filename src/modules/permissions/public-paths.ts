/**
 * Páginas abertas a quem não entrou na conta (D-035).
 *
 * D-040 (11/12/2026) ampliou a lista com a vitrine do Membro Apoiador (abaixo).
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
  // D-045: cadastro de menores (a página confere a chave e mostra aviso se desligada).
  "/cadastrar/menor",
  "/recuperar-senha",
  "/redefinir-senha",
  "/termos",
  "/privacidade",
  "/moderacao/politica",
  "/acesso-negado",
  // Membro Apoiador (D-039/D-040): quem acabou de assinar no Instagram chega aqui sem conta.
  "/apoiador",
  "/apoiador/entrar",
  // D-042: vitrine dos planos (gratuito e Membro Apoiador) aberta a visitantes.
  "/planos",
  // D-043: pedido de contato de organizações (o formulário completo exige conta).
  "/cadastrar-organizacao",
  // D-046: versão institucional da Defesa Planetária e validação pública de certificados.
  "/defesa-planetaria",
  "/defesa-planetaria/campanhas",
  "/defesa-planetaria/imagem",
  "/certificados",
  // D-049: resultados da busca do site. Cada resultado segue as regras de quem busca, então o
  // visitante só vê o que já é público.
  "/busca",
  // D-050: página de links do Clube (estilo Linktree), feita para a bio do Instagram.
  "/links",
]);

/**
 * Vitrine aberta a visitantes (D-040, Membro Apoiador): Sobre, diretório de
 * organizações (com a página pública e o logo de cada uma), vitrines de cursos,
 * notícias e Biblioteca. Cada página continua aplicando as próprias regras:
 * organização não pública não aparece, e baixar arquivo da Biblioteca
 * (/biblioteca/arquivo/...) continua exigindo conta.
 */
const PUBLIC_PATTERNS: readonly RegExp[] = [
  /^\/sobre$/,
  /^\/organizacoes$/,
  /^\/o\/[^/]+$/,
  /^\/o\/[^/]+\/logo$/,
  /^\/cursos$/,
  /^\/cursos\/[^/]+$/,
  /^\/blog$/,
  /^\/biblioteca$/,
  // D-045: link do responsável (explica o pedido e manda entrar; decidir exige conta).
  /^\/responsavel\/[A-Za-z0-9_-]+$/,
  /^\/biblioteca\/(?!(?:novo|meus|recursos|arquivo)$)[^/]+$/,
  // D-046: detalhes públicos de cada campanha e validação por código (o PDF exige conta).
  /^\/defesa-planetaria\/campanhas\/[a-z0-9-]+$/,
  /^\/certificados\/[A-Za-z0-9-]+$/,
];

/** Prefixos de rotas técnicas com verificação própria. */
const PUBLIC_PREFIXES = ["/auth/", "/api/"];

export function isPublicPath(pathname: string): boolean {
  const path = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (PUBLIC_EXACT.has(path)) return true;
  if (PUBLIC_PATTERNS.some((re) => re.test(path))) return true;
  return PUBLIC_PREFIXES.some((prefix) => path.startsWith(prefix));
}
