import type { Metadata } from "next";
import Image from "next/image";
import { CLUB_LINK_GROUPS, LINKTREE_URL, linkDomain, isThumbnail } from "@/modules/site";
import { LinksView, type ViewGroup } from "./links-view";

export const metadata: Metadata = {
  title: "Links do Clube Centauri",
  description:
    "Todos os links do Clube de Astronomia Centauri em um só lugar: cursos, parceiros, CentauriCast, WhatsApp, Instagram e a Comunidade Centauri.",
};

/**
 * Página de links no estilo do Linktree (D-050), aberta a visitantes. Mesmo céu estrelado
 * do topo da página inicial, ocupando a página toda. O visitante escolhe entre cartões com
 * imagem e lista só de texto; a escolha fica guardada no navegador.
 */
export default function ClubLinksPage() {
  const groups: ViewGroup[] = CLUB_LINK_GROUPS.map((g) => ({
    ...g,
    links: g.links.map((l) => ({ ...l, domain: linkDomain(l.href), thumbnail: isThumbnail(l) })),
  }));
  return (
    <div className="full-bleed starfield -my-8 min-h-[calc(100vh-4rem)] text-white">
      <div className="mx-auto flex max-w-2xl flex-col items-center px-4 pb-16 pt-10 text-center sm:pt-14">
        <Image
          src="/logo-centauri-brilho.png"
          alt="Logo do Clube de Astronomia Centauri"
          width={512}
          height={512}
          priority
          className="-my-8 h-32 w-32 sm:h-36 sm:w-36"
        />
        <h1 className="display mt-6 text-3xl sm:text-4xl">
          <span className="block text-star-400">Clube de Astronomia</span>
          <span className="mt-1 block">Centauri</span>
        </h1>
        <p className="mt-3 max-w-md text-brand-100">
          Reconhecido pela NASA · Maior clube de astronomia do Brasil. Todos os nossos links em um só lugar.
        </p>

        <LinksView groups={groups} />

        <p className="mt-12 text-xs text-brand-200">
          Também no{" "}
          <a href={LINKTREE_URL} className="underline underline-offset-2 hover:text-white">
            Linktree do Clube
          </a>
          .
        </p>
      </div>
    </div>
  );
}
