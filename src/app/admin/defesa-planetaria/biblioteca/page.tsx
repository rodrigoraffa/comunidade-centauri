import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, Hidden } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import {
  formatLabel,
  LEVEL_LABELS,
  listCampaignsForAdmin,
  listResourceCategories,
  listResourcesForAdmin,
  listXpRules,
} from "@/modules/planetary-defense";
import { createResourceAction, deleteCategoryAction, saveCategoryAction } from "../actions";
import { PdNav } from "../_nav";
import { ResourceForm } from "./resource-form";

export const metadata: Metadata = { title: "Biblioteca do Pesquisador · Defesa Planetária" };

export default async function LibraryAdmin() {
  const actor = await requireAdmin("planetary.manage");
  const db = getDb();
  const [resources, categories, campaigns, rules] = await Promise.all([
    listResourcesForAdmin(db, actor),
    listResourceCategories(db),
    listCampaignsForAdmin(db, actor),
    listXpRules(db),
  ]);
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">Biblioteca do Pesquisador</h1>
        <PdNav />
      </div>
      <section className="space-y-2" aria-labelledby="materiais">
        <h2 id="materiais" className="text-lg font-semibold">
          Materiais ({resources.length})
        </h2>
        {resources.length === 0 ? <p className="card">Nenhum material ainda.</p> : null}
        <ul className="divide-y rounded-xl border bg-white">
          {resources.map(({ resource: r, categoryName, campaignTitle }) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span>
                <Link href={`/admin/defesa-planetaria/biblioteca/${r.id}`} className="link">
                  {r.title}
                </Link>
                <span className="block text-xs text-slate-600">
                  {categoryName} · {LEVEL_LABELS[r.level]} · {formatLabel(r)}
                  {campaignTitle ? ` · ${campaignTitle}` : ""} · {r.published ? "publicado" : "não publicado"}
                  {r.kind === "file" && !r.filePath ? " · falta enviar o arquivo" : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card space-y-3" aria-labelledby="novo">
        <h2 id="novo" className="text-lg font-semibold">
          Novo material
        </h2>
        <p className="text-sm text-slate-600">
          Para arquivos (PDF, apresentações, imagens, ZIP), crie o material sem publicar, envie o arquivo na tela
          seguinte e depois publique.
        </p>
        <ResourceForm
          action={createResourceAction}
          categories={categories}
          campaigns={campaigns}
          rules={rules}
          submitLabel="Criar material"
        />
      </section>
      <section className="card space-y-3" aria-labelledby="categorias">
        <h2 id="categorias" className="text-lg font-semibold">
          Categorias
        </h2>
        <ul className="space-y-2">
          {categories.map((c) => (
            <li key={c.id} className="flex flex-wrap items-end gap-3 border-b pb-2">
              <ActionForm action={saveCategoryAction} submitLabel="Salvar" className="flex flex-wrap items-end gap-2">
                <Hidden values={{ id: c.id }} />
                <Field name="name" label="Nome" defaultValue={c.name} />
                <Field name="position" label="Ordem" defaultValue={String(c.position)} inputMode="numeric" />
              </ActionForm>
              <InlineAction action={deleteCategoryAction} fields={{ id: c.id }} label="Apagar" variant="danger" />
            </li>
          ))}
        </ul>
        <ActionForm
          action={saveCategoryAction}
          submitLabel="Criar categoria"
          className="flex flex-wrap items-end gap-2"
        >
          <Field name="name" label="Nova categoria" />
          <Field name="position" label="Ordem" defaultValue="60" inputMode="numeric" />
        </ActionForm>
      </section>
    </div>
  );
}
