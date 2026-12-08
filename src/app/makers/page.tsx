import type { Metadata } from "next";
import { Catalog } from "../biblioteca/catalog";

export const metadata: Metadata = { title: "Centauri Makers" };

export default async function MakersPage({ searchParams }: PageProps<"/makers">) {
  return (
    <Catalog
      kind="maker"
      searchParams={await searchParams}
      title="Centauri Makers"
      intro="Projetos de foguetes, robótica, impressão 3D e experimentos, com arquivos, lista de materiais e passo a passo."
    />
  );
}
