import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Checkbox, CheckboxGroup, Field, Select } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { Uploader } from "@/components/uploader";
import { getDb } from "@/lib/db";
import { formatBytes } from "@/lib/format";
import { requireUser } from "@/modules/accounts/session";
import {
  getFormAccess,
  MAX_REQUEST_FILES,
  REQUEST_FILE_ACCEPT,
  REQUEST_KIND_LABELS,
  REQUEST_STATUS_LABELS,
  SCIENCE_AREAS,
  UFS,
} from "@/modules/organization-requests";
import { confirmFileAction, prepareFileAction, removeFileAction, submitFormAction } from "../../actions";

export const metadata: Metadata = { title: "Formulário de cadastro da organização", robots: { index: false } };

export default async function OrganizationFormPage(props: PageProps<"/cadastrar-organizacao/formulario/[token]">) {
  const { token } = await props.params;
  const actor = await requireUser(`/cadastrar-organizacao/formulario/${token}`);
  const access = await getFormAccess(getDb(), actor, token);

  if (access.state !== "open") {
    const message =
      access.state === "invalid"
        ? "Este link é inválido ou venceu. Peça um novo ao Clube Centauri."
        : access.state === "taken"
          ? "Este formulário já foi preenchido por outra conta. Se for você, entre com a conta usada no envio."
          : `Formulário de ${access.orgName} enviado. Situação: ${REQUEST_STATUS_LABELS[access.status]}. A administração do Clube Centauri avisa por aqui quando houver novidade.`;
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-2xl font-bold">Formulário de cadastro</h1>
        <p className="card" role="status">
          {message}
        </p>
        <p>
          <Link href="/organizacoes/minhas" className="link">
            Ver minhas organizações e solicitações
          </Link>
        </p>
      </div>
    );
  }

  const r = access.request;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Formulário de cadastro da organização</h1>
        <p className="text-slate-700">
          Preencha com calma: a administração do Clube Centauri analisa cada solicitação. Você será o administrador da
          organização se ela for aprovada. Campos com * são obrigatórios.
        </p>
      </header>

      {r.status === "changes_requested" && r.changesMessage ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950" role="status">
          <p className="font-medium">A administração pediu ajustes:</p>
          <p className="mt-1 whitespace-pre-line text-sm">{r.changesMessage}</p>
        </div>
      ) : null}

      <ActionForm
        action={submitFormAction.bind(null, token)}
        submitLabel="Enviar formulário"
        successContent={
          <p className="mt-2 text-sm">
            Acompanhe em{" "}
            <Link href="/organizacoes/minhas" className="link">
              Minhas organizações
            </Link>
            .
          </p>
        }
      >
        <fieldset className="card space-y-4">
          <legend className="px-1 text-lg font-semibold">Identificação</legend>
          <Field name="orgName" label="Nome da organização" required maxLength={160} defaultValue={r.orgName} />
          <Select
            name="kind"
            label="Categoria"
            required
            defaultValue={r.kind ?? ""}
            options={[
              { value: "", label: "Escolha" },
              ...Object.entries(REQUEST_KIND_LABELS).map(([value, label]) => ({ value, label })),
            ]}
          />
          <Field
            name="linkedInstitution"
            label="Instituição vinculada"
            hint="Escola, universidade ou instituição a que a organização pertence, se houver."
            maxLength={160}
            defaultValue={r.linkedInstitution ?? ""}
          />
          <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
            <Field name="city" label="Cidade" required maxLength={120} defaultValue={r.city ?? ""} />
            <Select
              name="state"
              label="Estado"
              required
              defaultValue={r.state ?? ""}
              options={[{ value: "", label: "—" }, ...UFS.map((uf) => ({ value: uf, label: uf }))]}
            />
          </div>
          <Field name="website" label="Site" type="url" maxLength={300} defaultValue={r.website ?? ""} />
          <Field
            name="socialLinks"
            label="Redes sociais"
            hint="Ex.: @clube no Instagram, canal no YouTube."
            maxLength={500}
            defaultValue={r.socialLinks ?? ""}
          />
        </fieldset>

        <fieldset className="card space-y-4">
          <legend className="px-1 text-lg font-semibold">Responsável</legend>
          <p className="text-sm text-slate-600">
            Estes dados ficam visíveis só para a administração do Clube Centauri.
          </p>
          <Field
            name="leaderFullName"
            label="Nome completo"
            required
            autoComplete="name"
            maxLength={160}
            defaultValue={r.leaderFullName ?? ""}
          />
          <Field
            name="leaderEmail"
            label="E-mail"
            type="email"
            required
            autoComplete="email"
            maxLength={254}
            defaultValue={r.leaderEmail ?? r.contactEmail ?? ""}
          />
          <Field
            name="leaderPhone"
            label="Telefone com DDD"
            type="tel"
            required
            autoComplete="tel"
            maxLength={30}
            defaultValue={r.leaderPhone ?? ""}
          />
          <Field name="leaderRole" label="Cargo ou função" required maxLength={120} defaultValue={r.leaderRole ?? ""} />
          <Field
            name="leaderRelationship"
            label="Vínculo com a organização"
            hint="Ex.: professor orientador, fundador, coordenador."
            maxLength={120}
            defaultValue={r.leaderRelationship ?? ""}
          />
        </fieldset>

        <fieldset className="card space-y-4">
          <legend className="px-1 text-lg font-semibold">Atividades</legend>
          <CheckboxGroup
            name="scienceAreas"
            legend="Áreas científicas"
            required
            options={SCIENCE_AREAS.map((a) => ({ value: a, label: a }))}
            defaultValues={r.scienceAreas}
          />
          <Field
            name="description"
            label="Descrição das atividades"
            type="textarea"
            required
            maxLength={3000}
            defaultValue={r.description ?? ""}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="foundedOn" label="Data de criação" type="date" defaultValue={r.foundedOn ?? ""} />
            <Field
              name="approxMembers"
              label="Número aproximado de integrantes"
              inputMode="numeric"
              maxLength={6}
              defaultValue={r.approxMembers ? String(r.approxMembers) : ""}
            />
          </div>
          <Field
            name="projects"
            label="Projetos desenvolvidos"
            type="textarea"
            maxLength={3000}
            defaultValue={r.projects ?? ""}
          />
          <Field
            name="competitions"
            label="Participação em olimpíadas ou competições"
            type="textarea"
            maxLength={2000}
            defaultValue={r.competitions ?? ""}
          />
        </fieldset>

        <Checkbox name="confirm" required>
          Confirmo que as informações são verdadeiras e que sou responsável pela organização.
        </Checkbox>
      </ActionForm>

      <section className="card space-y-3" aria-labelledby="arquivos">
        <h2 id="arquivos" className="text-lg font-semibold">
          Fotos e materiais (opcional)
        </h2>
        <p className="text-sm text-slate-600">
          Até {MAX_REQUEST_FILES} arquivos. Ficam privados: só a administração vê. Não envie fotos de menores sem
          autorização registrada.
        </p>
        {access.files.length > 0 ? (
          <ul className="space-y-2">
            {access.files.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  {f.originalName} <span className="text-slate-600">({formatBytes(f.sizeBytes)})</span>
                </span>
                <InlineAction
                  action={removeFileAction.bind(null, token)}
                  fields={{ fileId: f.id }}
                  label="Remover"
                  variant="danger"
                />
              </li>
            ))}
          </ul>
        ) : null}
        {access.files.length < MAX_REQUEST_FILES ? (
          <Uploader
            label="Enviar arquivo"
            accept={REQUEST_FILE_ACCEPT}
            hint="PDF ou imagem (PNG, JPG, WebP), até 10 MB."
            prepare={prepareFileAction.bind(null, token)}
            confirm={confirmFileAction.bind(null, token)}
          />
        ) : null}
      </section>
    </div>
  );
}
