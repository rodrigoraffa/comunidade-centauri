import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { formatBytes } from "@/lib/format";
import { requireUser } from "@/modules/accounts/session";
import { ACCEPT_ATTRIBUTE, ACCESS_LABELS, getMaterialPage, listCategories, STATUS_LABELS } from "@/modules/library";
import {
  confirmUploadAction,
  prepareUploadAction,
  removeFileAction,
  reviewMaterialAction,
  setMaterialFeaturedAction,
  setMaterialStatusAction,
  submitMaterialAction,
  updateMaterialAction,
} from "../../actions";
import { MaterialForm } from "../../material-form";
import { Uploader } from "@/components/uploader";

export const metadata: Metadata = { title: "Editar material", robots: { index: false } };

export default async function EditMaterialPage({ params }: PageProps<"/biblioteca/[slug]/editar">) {
  const { slug } = await params;
  const actor = await requireUser(`/biblioteca/${slug}/editar`);
  const db = getDb();
  const page = await getMaterialPage(db, actor, slug);
  if (!page) notFound();
  // Em revisão (ou publicado), quem enviou volta para a página do material, que mostra a situação.
  if (!page.can.edit && !page.can.review) redirect(`/biblioteca/${page.material.slug}`);
  const { material: m, can } = page;
  const categories = await listCategories(db);

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/biblioteca/${m.slug}`} className="link text-sm">
          ← Ver página do material
        </Link>
        <h1 className="mt-1 text-2xl font-bold">{m.title}</h1>
        <p className="text-sm text-slate-700">
          Situação: <strong>{STATUS_LABELS[m.status]}</strong> · Acesso: {ACCESS_LABELS[m.access]}
        </p>
        {m.status === "rejected" && m.reviewNote ? (
          <p
            role="status"
            className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950"
          >
            Orientação da revisão: {m.reviewNote}
          </p>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <section className="card space-y-4" aria-labelledby="dados">
          <h2 id="dados" className="text-lg font-semibold">
            Dados
          </h2>
          {can.edit ? (
            <MaterialForm
              action={updateMaterialAction}
              submitLabel="Salvar"
              values={{ ...m, id: m.id }}
              categories={categories}
              isEditor={can.review}
            />
          ) : (
            <p className="text-sm text-slate-700">Em revisão: os dados não podem ser alterados agora.</p>
          )}
        </section>

        <aside className="space-y-4">
          <section className="card space-y-3" aria-labelledby="arquivos">
            <h2 id="arquivos" className="font-semibold">
              Arquivos
            </h2>
            {page.files.length === 0 ? <p className="text-sm text-slate-700">Nenhum arquivo ainda.</p> : null}
            <ul className="space-y-2 text-sm">
              {page.files.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {f.originalName} <span className="text-slate-600">({formatBytes(f.sizeBytes)})</span>
                  </span>
                  {can.edit ? (
                    <InlineAction
                      action={removeFileAction}
                      fields={{ fileId: f.id }}
                      label="Remover"
                      variant="danger"
                    />
                  ) : null}
                </li>
              ))}
            </ul>
            {can.edit ? (
              <Uploader
                accept={ACCEPT_ATTRIBUTE}
                hint="PDF, Word, PowerPoint, Excel, STL, imagens ou ZIP, até 50 MB cada. O conteúdo é conferido depois do envio."
                prepare={prepareUploadAction.bind(null, m.id)}
                confirm={confirmUploadAction.bind(null, m.id)}
              />
            ) : null}
          </section>

          {can.submit ? (
            <section className="card space-y-2" aria-labelledby="enviar">
              <h2 id="enviar" className="font-semibold">
                Enviar para revisão
              </h2>
              <p className="text-sm text-slate-700">
                A equipe Centauri confere qualidade, autoria e licença antes de publicar. Você será avisado.
              </p>
              <InlineAction
                action={submitMaterialAction}
                fields={{ id: m.id }}
                label="Enviar para revisão"
                variant="primary"
              />
            </section>
          ) : null}

          {can.review && m.status === "submitted" ? (
            <section className="card space-y-3" aria-labelledby="revisao">
              <h2 id="revisao" className="font-semibold">
                Revisão editorial
              </h2>
              <InlineAction
                action={reviewMaterialAction}
                fields={{ id: m.id, approve: "true" }}
                label="Publicar"
                variant="primary"
              >
                <label className="sr-only" htmlFor="review-access">
                  Acesso ao publicar
                </label>
                <select id="review-access" name="access" defaultValue={m.access} className="input w-auto py-1 text-sm">
                  {Object.entries(ACCESS_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </InlineAction>
              <InlineAction
                action={reviewMaterialAction}
                fields={{ id: m.id, approve: "false" }}
                label="Devolver"
                variant="danger"
              >
                <label className="sr-only" htmlFor="review-note">
                  O que precisa ser ajustado
                </label>
                <input
                  id="review-note"
                  name="note"
                  required
                  maxLength={1000}
                  placeholder="O que ajustar"
                  className="input w-56 py-1 text-sm"
                />
              </InlineAction>
            </section>
          ) : null}

          {can.review && m.status !== "submitted" ? (
            <section className="card space-y-2" aria-labelledby="publicacao">
              <h2 id="publicacao" className="font-semibold">
                Publicação
              </h2>
              <div className="flex flex-wrap gap-2">
                {m.status !== "published" ? (
                  <InlineAction
                    action={setMaterialStatusAction}
                    fields={{ id: m.id, status: "published" }}
                    label="Publicar"
                    variant="primary"
                  />
                ) : (
                  <InlineAction
                    action={setMaterialStatusAction}
                    fields={{ id: m.id, status: "archived" }}
                    label="Arquivar"
                    variant="danger"
                  />
                )}
                <InlineAction
                  action={setMaterialFeaturedAction}
                  fields={{ id: m.id, featured: m.featured ? "false" : "true" }}
                  label={m.featured ? "Tirar destaque" : "Destacar na página inicial"}
                />
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
