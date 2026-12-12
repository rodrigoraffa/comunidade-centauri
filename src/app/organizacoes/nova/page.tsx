import type { Metadata } from "next";
import { ActionForm, Field, ImageField, Select } from "@/components/form";
import { redirect } from "next/navigation";
import { requireUser } from "@/modules/accounts/session";
import { LOGO_ACCEPT, MAX_LOGO_BYTES } from "@/modules/organizations";
import { can } from "@/modules/permissions";
import { createGroupAction, requestSchoolAction } from "@/app/o/actions";

export const metadata: Metadata = { title: "Nova organização" };

/**
 * Criação direta de organização: só a administração Centauri (D-043). As demais
 * pessoas seguem o processo de solicitação em /cadastrar-organizacao.
 */
export default async function NewOrganizationPage() {
  const actor = await requireUser("/organizacoes/nova");
  if (!can(actor, "group.create")) redirect("/cadastrar-organizacao");
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="card space-y-4" aria-labelledby="grupo">
        <h1 id="grupo" className="text-2xl font-bold">
          Criar grupo
        </h1>
        <p className="text-sm text-slate-700">
          Criação direta pela administração Centauri. O caminho normal é a solicitação aprovada no painel; use esta
          página só para casos excepcionais. Você será o administrador do grupo.
        </p>
        <ActionForm action={createGroupAction} submitLabel="Criar grupo">
          <Select
            name="type"
            label="Tipo"
            options={[
              { value: "independent_group", label: "Grupo independente" },
              { value: "team", label: "Equipe" },
              { value: "study_group", label: "Grupo de estudo" },
            ]}
          />
          <Field name="name" label="Nome" required maxLength={160} />
          <ImageField
            name="logo"
            label="Logo"
            accept={LOGO_ACCEPT}
            maxBytes={MAX_LOGO_BYTES}
            hint="Opcional. PNG, JPEG ou WebP, até 1 MB. De preferência quadrado."
          />
          <Field name="area" label="Área principal" hint="Ex.: astronomia, robótica, foguetes." maxLength={120} />
          <Field
            name="municipalityIbge"
            label="Município (código IBGE)"
            inputMode="numeric"
            maxLength={7}
            hint="Opcional. 7 dígitos."
          />
          <Field name="description" label="Apresentação" type="textarea" maxLength={5000} />
        </ActionForm>
      </section>
      <section className="card space-y-4" aria-labelledby="escola">
        <h2 id="escola" className="text-2xl font-bold">
          Cadastrar escola
        </h2>
        <p className="text-sm text-slate-700">
          Cadastro direto pela administração Centauri: a escola fica pendente até ser aprovada em Organizações.
        </p>
        <ActionForm action={requestSchoolAction} submitLabel="Enviar pedido de cadastro">
          <Field name="name" label="Nome da escola" required maxLength={160} />
          <Field
            name="inepCode"
            label="Código INEP"
            inputMode="numeric"
            maxLength={8}
            hint="8 dígitos. Está no Censo Escolar e no site do INEP."
          />
          <Field
            name="municipalityIbge"
            label="Município (código IBGE)"
            inputMode="numeric"
            maxLength={7}
            hint="Opcional. 7 dígitos."
          />
          <Field name="description" label="Apresentação" type="textarea" maxLength={5000} />
        </ActionForm>
      </section>
    </div>
  );
}
