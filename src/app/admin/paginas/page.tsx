import type { Metadata } from "next";
import { ActionForm, Checkbox, Field, Hidden, Select } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { FAQ_PAGES } from "@/lib/db/schema";
import { requireAdmin } from "@/modules/accounts/session";
import { FAQ_PAGE_LABELS, instagramSubscribeUrl, listFaqsForAdmin, supporterPriceNote } from "@/modules/site";
import { deleteFaqAction, saveFaqAction, saveSettingsAction } from "./actions";

export const metadata: Metadata = { title: "Páginas públicas" };

const PAGE_OPTIONS = FAQ_PAGES.map((p) => ({ value: p, label: FAQ_PAGE_LABELS[p] }));

export default async function PublicPagesAdmin() {
  const actor = await requireAdmin("site.manage");
  const db = getDb();
  const [url, priceNote, faqs] = await Promise.all([
    instagramSubscribeUrl(db),
    supporterPriceNote(db),
    listFaqsForAdmin(db, actor),
  ]);
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Páginas públicas</h1>
        <p className="text-slate-700">
          Link oficial da assinatura no Instagram e perguntas frequentes das páginas Membro Apoiador, Planos e Cadastro
          de organizações. Toda alteração fica registrada na auditoria.
        </p>
      </div>

      <section className="card space-y-3" aria-labelledby="assinatura">
        <h2 id="assinatura" className="text-lg font-semibold">
          Assinatura pelo Instagram
        </h2>
        <ActionForm action={saveSettingsAction} submitLabel="Salvar">
          <Field
            name="instagramSubscribeUrl"
            label="Link da página oficial de assinaturas"
            defaultValue={url ?? ""}
            maxLength={500}
            hint="Começa com https://. Usado nos botões “Assinar no Instagram”. Vazio volta ao valor configurado na Vercel."
          />
          <Field
            name="supporterPriceNote"
            label="Valor da assinatura (texto)"
            defaultValue={priceNote ?? ""}
            maxLength={200}
            hint="Opcional. Ex.: “R$ 7,99 por mês, cobrado pelo Instagram”. Vazio: a página não mostra valor."
          />
        </ActionForm>
      </section>

      <section className="space-y-3" aria-labelledby="perguntas">
        <h2 id="perguntas" className="text-lg font-semibold">
          Perguntas frequentes ({faqs.length})
        </h2>
        {faqs.length === 0 ? <p className="card">Nenhuma pergunta cadastrada.</p> : null}
        <ul className="space-y-3">
          {faqs.map((f) => (
            <li key={f.id} className="card space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold">{f.question}</p>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">
                  {FAQ_PAGE_LABELS[f.page]} · {f.published ? "publicada" : "oculta"} · ordem {f.position}
                </span>
              </div>
              <p className="whitespace-pre-line text-sm text-slate-700">{f.answer}</p>
              <details>
                <summary className="cursor-pointer text-sm underline underline-offset-2">Editar</summary>
                <div className="mt-3">
                  <FaqForm values={f} />
                </div>
              </details>
              <InlineAction action={deleteFaqAction} fields={{ id: f.id }} label="Apagar" variant="danger" />
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-3" aria-labelledby="nova">
        <h2 id="nova" className="text-lg font-semibold">
          Nova pergunta
        </h2>
        <FaqForm />
      </section>
    </div>
  );
}

function FaqForm({
  values,
}: {
  values?: { id: string; page: string; question: string; answer: string; position: number; published: boolean };
}) {
  return (
    <ActionForm action={saveFaqAction} submitLabel={values ? "Salvar pergunta" : "Criar pergunta"}>
      {values ? <Hidden values={{ id: values.id }} /> : null}
      <Select name="page" label="Página" options={PAGE_OPTIONS} defaultValue={values?.page} required />
      <Field name="question" label="Pergunta" defaultValue={values?.question} required maxLength={200} />
      <Field name="answer" label="Resposta" type="textarea" defaultValue={values?.answer} required maxLength={2000} />
      <Field
        name="position"
        label="Ordem"
        inputMode="numeric"
        defaultValue={String(values?.position ?? 0)}
        hint="Menor aparece primeiro."
      />
      <Checkbox name="published" defaultChecked={values?.published ?? true}>
        Publicada
      </Checkbox>
    </ActionForm>
  );
}
