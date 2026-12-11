import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentActor } from "@/modules/accounts/session";
import { can } from "@/modules/permissions";
import { Catalog } from "../biblioteca/catalog";

export const metadata: Metadata = { title: "Centauri Makers" };

export default async function MakersPage({ searchParams }: PageProps<"/makers">) {
  const actor = await getCurrentActor();
  const full = can(actor, "supporter.area.view");
  return (
    <div className="space-y-6">
      {full ? null : (
        <p role="note" className="rounded-xl border border-star-400 bg-white p-4 text-sm text-slate-800">
          Você vê os projetos e seus resumos. O passo a passo, a lista de materiais e os arquivos são exclusivos dos
          Membros Apoiadores.{" "}
          <Link href="/apoiador" className="link">
            Saiba como apoiar
          </Link>
          .
        </p>
      )}
      <Catalog
        kind="maker"
        searchParams={await searchParams}
        title="Centauri Makers"
        intro="Projetos de foguetes, robótica, impressão 3D e experimentos, com arquivos, lista de materiais e passo a passo."
      />
    </div>
  );
}
