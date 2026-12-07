import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { canCreateMaterial, listCategories } from "@/modules/library";
import { can } from "@/modules/permissions";
import { createMaterialAction } from "../actions";
import { MaterialForm } from "../material-form";

export const metadata: Metadata = { title: "Novo material" };

export default async function NewMaterialPage({ searchParams }: PageProps<"/biblioteca/novo">) {
  const actor = await requireUser("/biblioteca/novo");
  if (!canCreateMaterial(actor)) redirect("/acesso-negado");
  const kind = (await searchParams).tipo === "maker" ? "maker" : "library";
  const isEditor = can(actor, "material.approve");
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">
        {kind === "maker" ? "Compartilhar projeto Makers" : "Enviar material para a Biblioteca"}
      </h1>
      <p className="text-slate-700">
        {isEditor
          ? "Depois de salvar, anexe os arquivos e publique."
          : "Depois de salvar, anexe os arquivos e envie para revisão. A equipe Centauri confere antes de publicar."}{" "}
        Informe sempre a autoria e a licença: só envie o que você pode compartilhar.
      </p>
      <section className="card">
        <MaterialForm
          action={createMaterialAction}
          submitLabel="Salvar e continuar"
          values={{ kind }}
          categories={await listCategories(getDb())}
          isEditor={isEditor}
        />
      </section>
    </div>
  );
}
