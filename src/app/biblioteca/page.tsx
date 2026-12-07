import type { Metadata } from "next";
import { Catalog } from "./catalog";

export const metadata: Metadata = { title: "Biblioteca Centauri" };

export default async function LibraryPage({ searchParams }: PageProps<"/biblioteca">) {
  return (
    <Catalog
      kind="library"
      searchParams={await searchParams}
      title="Biblioteca Centauri"
      intro="Materiais educacionais e técnicos para clubes, professores e estudantes."
    />
  );
}
