import { scoreText } from "./text";

/**
 * Quem vê a página na busca. `public`: todos; `account`: todos, mas visitantes veem o aviso de
 * que precisam entrar (o nome da página não é segredo e ajuda a descobrir o site); `guest`: só quem
 * não entrou; `admin` e `moderation`: só quem tem o papel. A página continua protegida no servidor.
 */
export type PageAudience = "public" | "account" | "guest" | "admin" | "moderation";

export interface SitePage {
  title: string;
  href: string;
  description: string;
  /** Palavras que as pessoas costumam digitar e não estão no título. */
  keywords: string;
  audience: PageAudience;
}

export const SITE_PAGES: readonly SitePage[] = [
  {
    title: "Início",
    href: "/",
    description: "Página inicial da Comunidade Centauri",
    keywords: "home principal inicio",
    audience: "public",
  },
  {
    title: "Crie seu clube de astronomia",
    href: "/assistente",
    description: "Responda algumas perguntas e receba um plano para tirar o clube do papel",
    keywords: "assistente criar clube fundar abrir montar grupo escola plano",
    audience: "public",
  },
  {
    title: "Fóruns",
    href: "/forum",
    description: "Conversas da comunidade",
    keywords: "forum discussao debate perguntas topicos",
    audience: "account",
  },
  {
    title: "Organizações",
    href: "/organizacoes",
    description: "Escolas, clubes e grupos da comunidade",
    keywords: "escolas clubes grupos diretorio instituicoes",
    audience: "public",
  },
  {
    title: "Cadastrar organização",
    href: "/cadastrar-organizacao",
    description: "Peça a entrada da sua escola, clube ou grupo",
    keywords: "escola clube grupo solicitar entrada cadastro organizacao",
    audience: "public",
  },
  {
    title: "Minhas organizações",
    href: "/organizacoes/minhas",
    description: "Organizações de que você participa",
    keywords: "meus clubes minha escola",
    audience: "account",
  },
  {
    title: "Centauri Makers",
    href: "/makers",
    description: "Projetos mão na massa: foguetes, telescópios e experimentos",
    keywords: "makers projetos maos na massa experimentos construir foguete telescopio",
    audience: "account",
  },
  {
    title: "Selo Centauri",
    href: "/selo",
    description: "Reconhecimento para clubes científicos",
    keywords: "selo certificacao reconhecimento bronze prata ouro",
    audience: "account",
  },
  {
    title: "Biblioteca",
    href: "/biblioteca",
    description: "Materiais de astronomia para estudar e ensinar",
    keywords: "materiais apostilas pdf aulas planos de aula olimpiada obmep oba livros",
    audience: "public",
  },
  {
    title: "Enviar material para a Biblioteca",
    href: "/biblioteca/novo",
    description: "Compartilhe um material com a comunidade",
    keywords: "enviar publicar compartilhar material",
    audience: "account",
  },
  {
    title: "Cursos e eventos",
    href: "/cursos",
    description: "Cursos, oficinas e eventos do Clube",
    keywords: "curso evento oficina aula palestra inscricao",
    audience: "public",
  },
  {
    title: "Meus cursos",
    href: "/conta/cursos",
    description: "Suas inscrições em cursos e eventos",
    keywords: "inscricoes minhas inscricoes certificados",
    audience: "account",
  },
  {
    title: "Validar certificado",
    href: "/certificados",
    description: "Confira se um certificado emitido pelo Clube é válido",
    keywords: "certificado validar verificar codigo autenticidade",
    audience: "public",
  },
  {
    title: "Calendário astronômico",
    href: "/calendario",
    description: "Fases da Lua, eclipses, chuvas de meteoros e eventos do céu",
    keywords: "calendario ceu lua eclipse meteoros planetas fases da lua eventos astronomicos",
    audience: "public",
  },
  {
    title: "Links do Clube",
    href: "/links",
    description: "Todos os links do Clube Centauri: cursos, parceiros, CentauriCast e redes sociais",
    keywords: "linktree links redes sociais instagram whatsapp youtube spotify facebook marketplace",
    audience: "public",
  },
  {
    title: "Estação Espacial (ISS)",
    href: "/iss",
    description: "Quando a Estação Espacial Internacional passa no seu céu",
    keywords: "iss estacao espacial internacional passagem satelite",
    audience: "public",
  },
  {
    title: "Defesa Planetária",
    href: "/defesa-planetaria",
    description: "Busca por asteroides com estudantes e escolas",
    keywords: "asteroides iasc nasa busca campanha defesa planetaria",
    audience: "public",
  },
  {
    title: "Campanhas de busca por asteroides",
    href: "/defesa-planetaria/campanhas",
    description: "Campanhas da Defesa Planetária",
    keywords: "campanha asteroides iasc equipes",
    audience: "public",
  },
  {
    title: "Treinamento da Defesa Planetária",
    href: "/defesa-planetaria/treinamento",
    description: "Aprenda a procurar asteroides",
    keywords: "treinamento astrometrica tutorial aprender",
    audience: "account",
  },
  {
    title: "Meu programa (Defesa Planetária)",
    href: "/defesa-planetaria/meu-programa",
    description: "Seu progresso, XP e participações",
    keywords: "xp progresso pontos participacao",
    audience: "account",
  },
  {
    title: "Ranking da Defesa Planetária",
    href: "/defesa-planetaria/ranking",
    description: "Classificação por XP",
    keywords: "ranking classificacao xp",
    audience: "account",
  },
  {
    title: "Conquistas da Defesa Planetária",
    href: "/defesa-planetaria/conquistas",
    description: "Medalhas e conquistas",
    keywords: "conquistas medalhas badges",
    audience: "account",
  },
  {
    title: "Biblioteca da Defesa Planetária",
    href: "/defesa-planetaria/biblioteca",
    description: "Vídeos e materiais do programa",
    keywords: "videos materiais asteroides",
    audience: "account",
  },
  {
    title: "Certificados da Defesa Planetária",
    href: "/defesa-planetaria/certificados",
    description: "Seus certificados do programa",
    keywords: "certificado",
    audience: "account",
  },
  {
    title: "Estação da Defesa Planetária",
    href: "/defesa-planetaria/estacao",
    description: "Painel da sua equipe",
    keywords: "estacao equipe painel",
    audience: "account",
  },
  {
    title: "Sobre a Comunidade",
    href: "/sobre",
    description: "Quem somos e o que é a Comunidade Centauri",
    keywords: "sobre quem somos clube centauri historia missao",
    audience: "public",
  },
  {
    title: "Conteúdos do Clube",
    href: "/conteudos",
    description: "Todos os textos do blog e episódios do CentauriCast",
    keywords: "blog podcast centauricast episodios artigos textos noticias",
    audience: "account",
  },
  {
    title: "Blog do Clube",
    href: "/blog",
    description: "Artigos publicados no site do Clube",
    keywords: "blog artigos noticias textos",
    audience: "guest",
  },
  {
    title: "Suporte",
    href: "/suporte",
    description: "Fale com a equipe e tire dúvidas",
    keywords: "ajuda contato duvida problema atendimento suporte faq",
    audience: "public",
  },
  {
    title: "Seja Membro Apoiador",
    href: "/apoiador",
    description: "Apoie o Clube e ganhe acesso à área exclusiva",
    keywords: "apoiador assinatura instagram assinar apoiar exclusivo membro",
    audience: "public",
  },
  {
    title: "Área do apoiador",
    href: "/painel",
    description: "Conteúdos exclusivos dos Membros Apoiadores",
    keywords: "painel apoiador exclusivo",
    audience: "account",
  },
  {
    title: "Planos",
    href: "/planos",
    description: "Plano gratuito e Membro Apoiador",
    keywords: "planos precos assinatura gratuito",
    audience: "public",
  },
  {
    title: "Minha conta",
    href: "/conta",
    description: "Seus dados e preferências",
    keywords: "perfil conta dados nome foto configuracoes",
    audience: "account",
  },
  {
    title: "Carteirinha virtual",
    href: "/conta/carteirinha",
    description: "Sua carteirinha da Comunidade Centauri",
    keywords: "carteirinha cartao membro categoria pontos",
    audience: "account",
  },
  {
    title: "Segurança da conta",
    href: "/conta/seguranca",
    description: "Senha e verificação em duas etapas",
    keywords: "senha seguranca mfa autenticador duas etapas",
    audience: "account",
  },
  {
    title: "Notificações",
    href: "/notificacoes",
    description: "Avisos da comunidade para você",
    keywords: "notificacoes avisos alertas",
    audience: "account",
  },
  {
    title: "Entrar",
    href: "/entrar",
    description: "Entre na sua conta",
    keywords: "login entrar acessar conta",
    audience: "guest",
  },
  {
    title: "Criar conta",
    href: "/cadastrar",
    description: "Cadastre-se de graça",
    keywords: "cadastro cadastrar registrar inscrever conta gratis",
    audience: "guest",
  },
  {
    title: "Recuperar senha",
    href: "/recuperar-senha",
    description: "Esqueceu a senha? Receba um link",
    keywords: "esqueci senha recuperar redefinir",
    audience: "guest",
  },
  {
    title: "Termos de uso",
    href: "/termos",
    description: "Regras de uso da plataforma",
    keywords: "termos regras uso",
    audience: "public",
  },
  {
    title: "Política de privacidade",
    href: "/privacidade",
    description: "Como tratamos os seus dados (LGPD)",
    keywords: "privacidade lgpd dados pessoais",
    audience: "public",
  },
  {
    title: "Política de moderação",
    href: "/moderacao/politica",
    description: "Regras de convivência e moderação",
    keywords: "moderacao regras convivencia denuncia",
    audience: "public",
  },
  {
    title: "Moderação",
    href: "/moderacao",
    description: "Fila de denúncias",
    keywords: "denuncias fila moderar",
    audience: "moderation",
  },
  {
    title: "Painel administrativo",
    href: "/admin",
    description: "Administração da plataforma",
    keywords: "admin administracao painel gestao",
    audience: "admin",
  },
];

export interface PageViewer {
  loggedIn: boolean;
  admin: boolean;
  moderator: boolean;
}

export function visiblePages(viewer: PageViewer): SitePage[] {
  return SITE_PAGES.filter((p) => {
    switch (p.audience) {
      case "public":
      case "account":
        return true;
      case "guest":
        return !viewer.loggedIn;
      case "admin":
        return viewer.admin;
      case "moderation":
        return viewer.moderator;
    }
  });
}

/** Páginas que combinam com a busca, mais relevantes primeiro. */
export function searchPages(terms: readonly string[], viewer: PageViewer, limit: number): SitePage[] {
  return visiblePages(viewer)
    .map((page) => ({ page, score: scoreText(terms, page.title, `${page.description} ${page.keywords}`) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.page.title.localeCompare(b.page.title, "pt-BR"))
    .slice(0, limit)
    .map((r) => r.page);
}
