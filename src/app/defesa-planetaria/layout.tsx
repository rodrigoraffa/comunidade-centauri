import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { getCurrentActor } from "@/modules/accounts/session";
import { getDb } from "@/lib/db";
import { can } from "@/modules/permissions";
import { rankingEnabled } from "@/modules/planetary-defense";
import { SECTIONS } from "./_components/ui";
import { SectionNav } from "./_components/section-nav";

export const metadata: Metadata = {
  title: { default: "Defesa Planetária", template: "%s · Defesa Planetária" },
  description: "Ciência cidadã na busca por asteroides e na proteção do nosso planeta.",
};

/**
 * Área da Defesa Planetária (D-046): fundo escuro de centro de operações, dentro
 * do layout da plataforma. Visitantes veem a versão institucional (Visão Geral e
 * Campanhas); as demais abas aparecem para quem entrou.
 */
export default async function PlanetaryDefenseLayout({ children }: LayoutProps<"/defesa-planetaria">) {
  const actor = await getCurrentActor().catch(() => null);
  const member = Boolean(actor && can(actor, "planetary.member"));
  const manager = Boolean(actor && can(actor, "planetary.manage"));
  const items = SECTIONS.filter((s) => member || !s.member);
  if (member && (await rankingEnabled(getDb()).catch(() => false)))
    items.splice(items.length - 1, 0, { href: "/defesa-planetaria/ranking", label: "Ranking", member: true });
  return (
    <div className="full-bleed starfield -my-8 min-h-[70vh] text-white">
      <div className="mx-auto max-w-6xl space-y-8 px-4 pb-16 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionNav items={items} />
        </div>
        {manager ? (
          <p className="-mt-4 text-right text-sm">
            <Link
              href="/admin/defesa-planetaria"
              className="inline-flex items-center gap-1 text-star-400 underline underline-offset-2 hover:text-white"
            >
              <Icon name="wrench" className="h-4 w-4" /> Gerenciar Defesa Planetária
            </Link>
          </p>
        ) : null}
        {children}
      </div>
    </div>
  );
}
