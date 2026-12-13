import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Checkbox, Field, Hidden } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { certificateHistory, listTemplates } from "@/modules/planetary-defense";
import { revokeCertificateAction, saveTemplateAction } from "../actions";
import { PdNav } from "../_nav";

export const metadata: Metadata = { title: "Certificados · Defesa Planetária" };

export default async function CertificatesAdmin() {
  const actor = await requireAdmin("planetary.manage");
  const db = getDb();
  const [templates, history] = await Promise.all([listTemplates(db, actor), certificateHistory(db, actor)]);
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">Certificados de participação</h1>
        <p className="text-slate-700">
          Emita os certificados na tela de cada campanha (individual ou em lote). Só recebe certificado quem teve a
          participação ativa validada pela coordenação. A validação pública fica em{" "}
          <Link href="/certificados" className="link">
            /certificados
          </Link>
          .
        </p>
        <PdNav />
      </div>

      <section className="space-y-3" aria-labelledby="modelos">
        <h2 id="modelos" className="text-lg font-semibold">
          Modelos
        </h2>
        <p className="text-sm text-slate-700">
          Marcadores: {"{campanha}"}, {"{periodo}"}, {"{carga_horaria}"} e {"{equipe}"}. O nome do participante, o
          código de validação, a data de emissão e a identificação do Clube entram sozinhos.
        </p>
        <ul className="space-y-3">
          {templates.map((t) => (
            <li key={t.id} className="card space-y-2">
              <p className="font-semibold">
                {t.name} {t.isDefault ? <span className="rounded bg-brand-50 px-2 text-xs">padrão</span> : null}
              </p>
              <p className="text-sm text-slate-700">{t.body}</p>
              <details>
                <summary className="cursor-pointer text-sm underline underline-offset-2">Editar</summary>
                <div className="mt-3">
                  <TemplateForm values={t} />
                </div>
              </details>
            </li>
          ))}
        </ul>
        <details className="card">
          <summary className="cursor-pointer font-semibold">Novo modelo</summary>
          <div className="mt-3">
            <TemplateForm />
          </div>
        </details>
      </section>

      <section className="space-y-3" aria-labelledby="historico">
        <h2 id="historico" className="text-lg font-semibold">
          Histórico de emissão ({history.length})
        </h2>
        {history.length === 0 ? <p className="card">Nenhum certificado emitido.</p> : null}
        <ul className="divide-y rounded-xl border bg-white">
          {history.map((h) => (
            <li key={h.id} className="space-y-2 px-4 py-3">
              <p>
                <span className="font-mono">{h.code}</span> · {h.holderName} · {h.campaignTitle} · emitido em{" "}
                {h.issuedAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                {h.revokedAt ? (
                  <span className="text-red-800"> · revogado ({h.revokedReason})</span>
                ) : (
                  <>
                    {" "}
                    ·{" "}
                    <a href={`/defesa-planetaria/certificados/${h.code}/pdf`} className="link">
                      PDF
                    </a>
                  </>
                )}
              </p>
              {!h.revokedAt ? (
                <InlineAction
                  action={revokeCertificateAction}
                  fields={{ certificateId: h.id }}
                  label="Revogar"
                  variant="danger"
                >
                  <label className="text-sm">
                    Motivo <input name="reason" className="input inline-block w-56" maxLength={500} required />
                  </label>
                </InlineAction>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function TemplateForm({
  values,
}: {
  values?: {
    id: string;
    name: string;
    body: string;
    signerName: string;
    signerRole: string;
    showPartner: boolean;
    partnerLine: string;
    isDefault: boolean;
  };
}) {
  return (
    <ActionForm action={saveTemplateAction} submitLabel={values ? "Salvar modelo" : "Criar modelo"}>
      <Hidden values={{ id: values?.id ?? "" }} />
      <Field name="name" label="Nome do modelo" defaultValue={values?.name} maxLength={120} />
      <Field
        name="body"
        label="Texto (depois de “Certificamos que NOME”)"
        type="textarea"
        defaultValue={values?.body}
        maxLength={2000}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="signerName" label="Assinatura: nome" defaultValue={values?.signerName} maxLength={120} />
        <Field name="signerRole" label="Assinatura: cargo" defaultValue={values?.signerRole} maxLength={120} />
      </div>
      <Field
        name="partnerLine"
        label="Menção à parceria"
        defaultValue={
          values?.partnerLine ?? "Em colaboração com a International Astronomical Search Collaboration (IASC)"
        }
        maxLength={200}
      />
      <Checkbox name="showPartner" defaultChecked={values?.showPartner ?? true}>
        Mostrar a menção à parceria (conforme as regras de uso da marca da IASC)
      </Checkbox>
      <Checkbox name="isDefault" defaultChecked={values?.isDefault ?? false}>
        Modelo padrão
      </Checkbox>
    </ActionForm>
  );
}
