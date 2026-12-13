import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Hidden, ImageField } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { Uploader } from "@/components/uploader";
import { getDb } from "@/lib/db";
import { formatBytes } from "@/lib/format";
import { requireAdmin } from "@/modules/accounts/session";
import { ACCEPT_ATTRIBUTE } from "@/modules/library";
import { LOGO_ACCEPT, MAX_LOGO_BYTES } from "@/modules/organizations";
import {
  formatLabel,
  getResourceAdmin,
  imageUrl,
  listCampaignsForAdmin,
  listResourceCategories,
  listXpRules,
} from "@/modules/planetary-defense";
import {
  confirmResourceUploadAction,
  deleteResourceAction,
  prepareResourceUploadAction,
  resourceCoverAction,
  updateResourceAction,
} from "../../actions";
import { PdNav } from "../../_nav";
import { ResourceForm } from "../resource-form";

export const metadata: Metadata = { title: "Material · Defesa Planetária" };

export default async function ResourceAdmin({ params }: PageProps<"/admin/defesa-planetaria/biblioteca/[id]">) {
  const { id } = await params;
  const actor = await requireAdmin("planetary.manage");
  const db = getDb();
  const r = await getResourceAdmin(db, actor, id);
  if (!r) notFound();
  const [categories, campaigns, rules] = await Promise.all([
    listResourceCategories(db),
    listCampaignsForAdmin(db, actor),
    listXpRules(db),
  ]);
  const cover = r.coverPath ? `/defesa-planetaria/imagem?p=${encodeURIComponent(r.coverPath)}` : null;
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/admin/defesa-planetaria/biblioteca" className="link text-sm">
          ← Biblioteca do Pesquisador
        </Link>
        <h1 className="text-2xl font-bold">{r.title}</h1>
        <PdNav />
      </div>
      <section className="card space-y-3" aria-labelledby="dados">
        <h2 id="dados" className="text-lg font-semibold">
          Dados do material
        </h2>
        <ResourceForm
          action={updateResourceAction}
          categories={categories}
          campaigns={campaigns}
          rules={rules}
          values={r}
          submitLabel="Salvar material"
        />
      </section>
      {r.kind === "file" ? (
        <section className="card space-y-3" aria-labelledby="arquivo">
          <h2 id="arquivo" className="text-lg font-semibold">
            Arquivo
          </h2>
          {r.filePath ? (
            <p className="text-sm">
              Atual: <strong>{r.fileName}</strong> · {formatLabel(r)}
              {r.sizeBytes ? ` · ${formatBytes(r.sizeBytes)}` : ""}. Enviar outro substitui este.
            </p>
          ) : (
            <p className="text-sm text-amber-800">Nenhum arquivo enviado ainda.</p>
          )}
          <Uploader
            accept={ACCEPT_ATTRIBUTE}
            hint="PDF, Word, PowerPoint, Excel, imagens ou ZIP, até 50 MB. O conteúdo é conferido depois do envio."
            prepare={prepareResourceUploadAction.bind(null, r.id)}
            confirm={confirmResourceUploadAction.bind(null, r.id)}
            label={r.filePath ? "Substituir arquivo" : "Enviar arquivo"}
          />
        </section>
      ) : null}
      <section className="card space-y-3" aria-labelledby="capa">
        <h2 id="capa" className="text-lg font-semibold">
          Capa ou miniatura
        </h2>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- prévia da capa
          <img src={imageUrl(r.coverPath)!} alt="" className="h-32 rounded border object-cover" />
        ) : null}
        <ActionForm action={resourceCoverAction} submitLabel="Enviar capa">
          <Hidden values={{ id: r.id }} />
          <ImageField
            name="cover"
            label="Imagem"
            accept={LOGO_ACCEPT}
            maxBytes={MAX_LOGO_BYTES}
            hint="PNG, JPEG ou WebP, até 1 MB, de preferência 16:9."
          />
        </ActionForm>
        {cover ? (
          <InlineAction
            action={resourceCoverAction}
            fields={{ id: r.id, remove: "1" }}
            label="Remover capa"
            variant="danger"
          />
        ) : null}
      </section>
      <InlineAction action={deleteResourceAction} fields={{ id: r.id }} label="Apagar material" variant="danger" />
    </div>
  );
}
