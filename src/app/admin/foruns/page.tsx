import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, Select } from "@/components/form";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { listCategories, listPublicForums } from "@/modules/forums";
import { createPublicForumAction } from "../actions";

export const metadata: Metadata = { title: "Fóruns públicos" };

export default async function AdminForumsPage() {
  await requireAdmin("forum.public.create");
  const db = getDb();
  const [categories, forums] = await Promise.all([listCategories(db), listPublicForums(db)]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Fóruns públicos</h1>
      <section className="card space-y-3" aria-labelledby="novo">
        <h2 id="novo" className="font-semibold">
          Criar fórum público
        </h2>
        <ActionForm action={createPublicForumAction} submitLabel="Criar fórum">
          <Select
            name="categoryId"
            label="Categoria"
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
          />
          <Field name="name" label="Nome" required maxLength={120} />
          <Field name="description" label="Descrição" type="textarea" maxLength={1000} />
        </ActionForm>
      </section>
      <section className="space-y-2" aria-labelledby="existentes">
        <h2 id="existentes" className="font-semibold">
          Fóruns existentes ({forums.length})
        </h2>
        <ul className="divide-y rounded-xl border border-slate-200 bg-white text-sm">
          {forums.map((f) => (
            <li key={f.id} className="p-3">
              <Link href={`/forum/${f.id}`} className="link">
                {f.name}
              </Link>{" "}
              <span className="text-slate-600">
                · {f.categoryName ?? "Sem categoria"} · {f.topicCount} tópicos
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
