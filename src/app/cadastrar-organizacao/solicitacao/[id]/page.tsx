import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Checkbox, CheckboxGroup, Field, ImageField, Select, SubmitButton } from "@/components/form";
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
import { LOGO_ACCEPT, MAX_LOGO_BYTES } from "@/modules/organizations";
import {
  confirmFileAction,
  prepareFileAction,
  removeFileAction,
  removeLogoAction,
  setLogoAction,
  submitFormAction,
} from "../../actions";
import { Mission, MissionForm, MissionPanel, MissionReview } from "./mission";

export const metadata: Metadata = { title: "Missão de cadastro da organização", robots: { index: false } };

const STEPS = [
  { title: "Identidade", badge: "🛰️" },
  { title: "Responsável", badge: "🧑‍🚀" },
  { title: "Atividades", badge: "🔭" },
  { title: "Logo e materiais", badge: "🎨" },
  { title: "Revisão e envio", badge: "🚀" },
];

/** Em que etapa fica cada campo (para abrir a etapa certa quando o envio volta com erro). */
const FIELD_STEPS: Record<string, number> = {
  orgName: 0,
  kind: 0,
  linkedInstitution: 0,
  city: 0,
  state: 0,
  website: 0,
  socialLinks: 0,
  foundedOn: 0,
  leaderFullName: 1,
  leaderEmail: 1,
  leaderPhone: 1,
  leaderRole: 1,
  leaderRelationship: 1,
  scienceAreas: 2,
  description: 2,
  approxMembers: 2,
  projects: 2,
  competitions: 2,
  confirm: 4,
};

export default async function OrganizationMissionPage(props: PageProps<"/cadastrar-organizacao/solicitacao/[id]">) {
  const { id } = await props.params;
  const actor = await requireUser(`/cadastrar-organizacao/solicitacao/${id}`);
  const access = await getFormAccess(getDb(), actor, id);

  if (access.state !== "open") {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        {access.state === "closed" ? (
          <div className="card space-y-2 text-center" role="status">
            <p className="text-4xl" aria-hidden="true">
              🚀
            </p>
            <h1 className="text-2xl font-bold">Missão enviada!</h1>
            <p>
              O cadastro de <strong>{access.orgName}</strong> está com a administração do Clube Centauri. Situação:{" "}
              {REQUEST_STATUS_LABELS[access.status]}.
            </p>
            <p className="text-sm text-slate-600">Você recebe um aviso na plataforma quando houver novidade.</p>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-bold">Formulário de cadastro</h1>
            <p className="card" role="status">
              Solicitação não encontrada. Use o link que o Clube Centauri enviou para você.
            </p>
          </>
        )}
        <p>
          <Link href="/organizacoes/minhas" className="link">
            Ver minhas organizações e solicitações
          </Link>
        </p>
      </div>
    );
  }

  const r = access.request;
  const logoUrl = r.logoPath
    ? `/cadastrar-organizacao/solicitacao/${r.id}/logo?v=${encodeURIComponent(r.logoPath)}`
    : null;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Missão: colocar {r.orgName} na Comunidade Centauri</h1>
        <p className="text-slate-700">
          Complete as cinco etapas. Na revisão você vê como a página da organização vai ficar. Depois do envio, a
          administração do Clube Centauri aprova e a organização fica disponível para todos. Campos com * são
          obrigatórios.
        </p>
      </header>

      {r.status === "changes_requested" && r.changesMessage ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950" role="status">
          <p className="font-medium">A administração pediu ajustes:</p>
          <p className="mt-1 whitespace-pre-line text-sm">{r.changesMessage}</p>
        </div>
      ) : null}

      <Mission steps={STEPS} fieldSteps={FIELD_STEPS}>
        <MissionForm action={submitFormAction.bind(null, r.id)}>
          <MissionPanel step={0}>
            <div className="card space-y-4">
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
              <Field name="foundedOn" label="Data de fundação" type="date" defaultValue={r.foundedOn ?? ""} />
              <Field
                name="website"
                label="Site oficial"
                type="url"
                hint="Começando com https://"
                maxLength={300}
                defaultValue={r.website ?? ""}
              />
              <Field
                name="socialLinks"
                label="Redes sociais"
                hint="Ex.: @clube no Instagram, canal no YouTube."
                maxLength={500}
                defaultValue={r.socialLinks ?? ""}
              />
            </div>
          </MissionPanel>

          <MissionPanel step={1}>
            <div className="card space-y-4">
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
              <Field
                name="leaderRole"
                label="Cargo ou função"
                required
                maxLength={120}
                defaultValue={r.leaderRole ?? ""}
              />
              <Field
                name="leaderRelationship"
                label="Vínculo com a organização"
                hint="Ex.: professor orientador, fundador, coordenador."
                maxLength={120}
                defaultValue={r.leaderRelationship ?? ""}
              />
            </div>
          </MissionPanel>

          <MissionPanel step={2}>
            <div className="card space-y-4">
              <div data-required-group>
                <CheckboxGroup
                  name="scienceAreas"
                  legend="Áreas científicas"
                  required
                  options={SCIENCE_AREAS.map((a) => ({ value: a, label: a }))}
                  defaultValues={r.scienceAreas}
                />
              </div>
              <Field
                name="description"
                label="Descrição das atividades"
                type="textarea"
                required
                maxLength={3000}
                hint="Aparece na página pública. Pelo menos 30 caracteres."
                defaultValue={r.description ?? ""}
              />
              <Field
                name="approxMembers"
                label="Número aproximado de integrantes"
                inputMode="numeric"
                maxLength={6}
                defaultValue={r.approxMembers ? String(r.approxMembers) : ""}
              />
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
            </div>
          </MissionPanel>

          <MissionPanel step={4}>
            <MissionReview logoUrl={logoUrl} kindLabels={REQUEST_KIND_LABELS} />
            <Checkbox name="confirm" required>
              Confirmo que as informações são verdadeiras e que sou responsável pela organização.
            </Checkbox>
            <SubmitButton label="Enviar para aprovação" />
          </MissionPanel>
        </MissionForm>

        <MissionPanel step={3}>
          <section className="card space-y-3" aria-labelledby="logo">
            <h3 id="logo" className="font-semibold">
              Logo
            </h3>
            {logoUrl ? (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- logo privado servido pela rota da solicitação */}
                <img src={logoUrl} alt="Logo enviado" className="h-20 w-20 rounded-lg border object-contain" />
                <InlineAction
                  action={removeLogoAction.bind(null, r.id)}
                  fields={{}}
                  label="Remover logo"
                  variant="danger"
                />
              </div>
            ) : null}
            <ActionForm action={setLogoAction.bind(null, r.id)} submitLabel={logoUrl ? "Trocar logo" : "Enviar logo"}>
              <ImageField
                name="logo"
                label="Imagem do logo"
                accept={LOGO_ACCEPT}
                maxBytes={MAX_LOGO_BYTES}
                hint="Opcional. PNG, JPEG ou WebP, até 1 MB. De preferência quadrado. Aparece na página pública depois da aprovação."
              />
            </ActionForm>
          </section>

          <section className="card space-y-3" aria-labelledby="arquivos">
            <h3 id="arquivos" className="font-semibold">
              Fotos e materiais (opcional)
            </h3>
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
                      action={removeFileAction.bind(null, r.id)}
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
                prepare={prepareFileAction.bind(null, r.id)}
                confirm={confirmFileAction.bind(null, r.id)}
              />
            ) : null}
          </section>
        </MissionPanel>
      </Mission>
    </div>
  );
}
