import type { IconName } from "@/components/icons";

/**
 * Página de links do Clube (/links), no estilo do Linktree (D-050).
 *
 * Cópia organizada dos links de https://linktr.ee/clubecentauri, conferida em 13/12/2026.
 * Para mudar um link, edite esta lista (sem migração). As imagens com endereço completo
 * vêm do próprio Linktree; as que começam com "/" estão em public/.
 */
export interface ClubLink {
  title: string;
  /** Linha curta abaixo do título no formato com imagem. */
  description?: string;
  href: string;
  /** Imagem do cartão. Sem imagem, o cartão mostra o ícone. */
  image?: string;
  /** Largura e altura da imagem em pixels. Quase quadrada vira miniatura ao lado do título. */
  imageSize?: readonly [number, number];
  icon: IconName;
}

export interface ClubLinkGroup {
  id: string;
  title: string;
  links: ClubLink[];
}

const LINKTREE_CDN = "https://ugc.production.linktr.ee";

export const LINKTREE_URL = "https://linktr.ee/clubecentauri";

export const CLUB_LINK_GROUPS: readonly ClubLinkGroup[] = [
  {
    id: "destaque",
    title: "Em destaque",
    links: [
      {
        title: "Qual telescópio devo comprar? Black Friday com o Clube Centauri",
        description: "Live no YouTube",
        href: "https://youtube.com/live/E4SB6kray3Y",
        image: `${LINKTREE_CDN}/a6be6dca-8e23-455c-8d9e-3f921443d1d4_maxresdefault.jpeg`,
        imageSize: [1280, 720],
        icon: "play",
      },
    ],
  },
  {
    id: "oportunidades",
    title: "Oportunidades",
    links: [
      {
        title: "Astronomy with English",
        description: "Curso do Clube Centauri na Hotmart",
        href: "https://go.hotmart.com/L107775726Q",
        image: `${LINKTREE_CDN}/af23e9a3-6ac1-424d-831a-31071cd7bf77_AstronomywithEnglishFullCourse.jpeg`,
        imageSize: [1920, 1080],
        icon: "cap",
      },
    ],
  },
  {
    id: "recomendacoes",
    title: "Recomendações do Clube Centauri",
    links: [
      {
        title: "FótonAstro: compre seu telescópio",
        description: "Parceira do Clube. Cupom CENTAURI",
        href: "https://fotonastro.com.br/ref/136",
        image: `${LINKTREE_CDN}/7bd50e33-593e-49ab-b77d-742f646894e9_Dwarf-mini-Banner-Horizontal.jpg-2.jpeg`,
        imageSize: [1190, 450],
        icon: "telescope",
      },
      {
        title: "Centauri Marketplace no WhatsApp",
        description: "Comunidade para comprar e vender equipamentos",
        href: "https://chat.whatsapp.com/KicnnhZgVnI8ft3gDYLDkD",
        image: `${LINKTREE_CDN}/1ff1cdb8-76a5-4985-a1d3-960b319b7ecf_677408404-1932563017414840-3303900145396483743-n.jpeg`,
        imageSize: [554, 554],
        icon: "users",
      },
      {
        title: "Livros de Astronomia",
        description: "Seleção do Clube no Mercado Livre",
        href: "https://mercadolivre.com/sec/1J3KzA8",
        icon: "book",
      },
    ],
  },
  {
    id: "centauricast",
    title: "CentauriCast",
    links: [
      {
        title: "Clube Centauri no YouTube",
        description: "Lives, aulas e episódios",
        href: "https://www.youtube.com/channel/UCdhHQrEeSuHGSqbOuDVpZQQ",
        image: `${LINKTREE_CDN}/f317e9de-b29c-44e0-86bb-c54eacb2b1e9_OOBbARwdTJxX4IK--48jcC9adK-RA7duKlEd5-ROpwE45XNI3ImmXYhCGh-FNnTmukrkZvRuf70-s900-c-k-c0x00ffffff-no-.jpeg`,
        imageSize: [900, 900],
        icon: "play",
      },
      {
        title: "CentauriCast no YouTube",
        description: "O podcast do Clube em vídeo",
        href: "https://www.youtube.com/playlist?list=PL3BCyUcc8JlBTx5dtFpJmHkvqY1LQ4A3B",
        image: `${LINKTREE_CDN}/41e530a2-5094-46a7-aa73-6741bc4aeaae_CentauriCast.png`,
        imageSize: [1080, 1080],
        icon: "radio",
      },
      {
        title: "CentauriCast no Spotify",
        description: "Ouça todos os episódios",
        href: "https://open.spotify.com/show/35xe4YeYXxEv50qsNukKKn",
        image: `${LINKTREE_CDN}/e7f7bd19-f612-45d3-b3ea-cfe1111c477b_image.png`,
        imageSize: [1080, 1080],
        icon: "radio",
      },
      {
        title: "Apoie o CentauriCast",
        description: "Contribua pelo Apoia.se",
        href: "https://apoia.se/centauricast",
        image: `${LINKTREE_CDN}/d2831dc8-7abd-4866-8a33-a06c01504d23_image.png`,
        imageSize: [1360, 906],
        icon: "heart",
      },
    ],
  },
  {
    id: "faca-parte",
    title: "Faça parte do Clube",
    links: [
      {
        title: "Deixe seu recado",
        description: "Fale com a equipe do Clube",
        href: "/suporte",
        icon: "message",
      },
      {
        title: "Observe a ISS",
        description: "Quando a Estação Espacial passa no seu céu",
        href: "https://www.clubecentauri.com.br/spotthestation",
        image: `${LINKTREE_CDN}/05cbc5fb-5ba7-4511-bdd6-142a8a0eab7d_image.png`,
        imageSize: [1280, 816],
        icon: "telescope",
      },
      {
        title: "Website do Clube Centauri",
        href: "https://clubecentauri.com.br",
        icon: "globe",
      },
      {
        title: "Canal do WhatsApp do Clube Centauri",
        href: "https://whatsapp.com/channel/0029VahEkbv1NCrPOMnLsr1L",
        icon: "message",
      },
      {
        title: "Facebook",
        href: "https://www.facebook.com/clubecentauri",
        icon: "users",
      },
      {
        title: "Instagram",
        href: "https://www.instagram.com/clubecentauri",
        icon: "star",
      },
    ],
  },
  {
    id: "comunidade",
    title: "Na Comunidade Centauri",
    links: [
      {
        title: "Seja Membro Apoiador",
        description: "Assine pelo Instagram e libere as áreas exclusivas",
        href: "/apoiador",
        icon: "star",
      },
      {
        title: "Crie seu clube de astronomia",
        description: "Um plano passo a passo para tirar o clube do papel",
        href: "/assistente",
        icon: "rocket",
      },
      {
        title: "Defesa Planetária",
        description: "Busca por asteroides com estudantes e escolas",
        href: "/defesa-planetaria",
        icon: "shield",
      },
    ],
  },
];

/** Texto curto do destino, mostrado no formato só texto (ex.: "youtube.com"). */
export function linkDomain(href: string): string {
  if (href.startsWith("/")) return `Comunidade Centauri · ${href}`;
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
}

/** Imagens quase quadradas (logos) ficam como miniatura; as largas ocupam o cartão inteiro. */
export function isThumbnail(link: Pick<ClubLink, "imageSize">): boolean {
  if (!link.imageSize) return false;
  const [w, h] = link.imageSize;
  return w / h < 1.2;
}
