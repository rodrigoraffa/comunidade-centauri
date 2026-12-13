import { ActionForm, Checkbox, Field, Hidden, Select } from "@/components/form";
import type { FormState } from "@/lib/form-state";
import { CAMPAIGN_STATUS_LABELS } from "@/modules/planetary-defense/rules";

type Values = Partial<{
  id: string;
  slug: string;
  number: number | null;
  year: number;
  title: string;
  summary: string;
  about: string;
  registrationStartsOn: string | null;
  registrationEndsOn: string | null;
  startsOn: string;
  endsOn: string;
  statusOverride: string | null;
  registrationMode: string;
  registrationUrl: string | null;
  participationInfo: string;
  publicTeamsCount: number | null;
  publicParticipantsCount: number | null;
  preliminaryDetectionsCount: number | null;
  provisionalDetectionsCount: number | null;
  resultsSummary: string;
  certificatesInfo: string;
  workloadHours: number | null;
  certificateTemplateId: string | null;
  published: boolean;
}>;

const n = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

const STATUS_OPTIONS = [
  { value: "", label: "Automático (pelas datas)" },
  ...Object.entries(CAMPAIGN_STATUS_LABELS).map(([value, label]) => ({ value, label: `Forçar: ${label}` })),
];

const MODE_OPTIONS = [
  { value: "internal", label: "Pela plataforma (botão Inscrever-se, a coordenação aceita)" },
  { value: "external", label: "Link externo de inscrição" },
  { value: "none", label: "Sem inscrição aberta (só orientação)" },
];

/** Formulário completo de campanha (criar e editar). */
export function CampaignForm({
  action,
  values = {},
  templates,
  submitLabel,
}: {
  action: (p: FormState, fd: FormData) => Promise<FormState>;
  values?: Values;
  templates: { id: string; name: string }[];
  submitLabel: string;
}) {
  return (
    <ActionForm action={action} submitLabel={submitLabel}>
      {values.id ? <Hidden values={{ id: values.id }} /> : null}
      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-2 font-semibold">Identificação</legend>
        <Field name="number" label="Número" defaultValue={n(values.number)} inputMode="numeric" />
        <Field name="year" label="Ano" defaultValue={n(values.year ?? new Date().getFullYear())} inputMode="numeric" />
        <Field
          name="slug"
          label="Endereço"
          defaultValue={values.slug}
          hint="Ex.: campanha-04-2028 (vira /defesa-planetaria/campanhas/…)."
        />
      </fieldset>
      <Field name="title" label="Nome da campanha" defaultValue={values.title} maxLength={200} />
      <Field name="summary" label="Resumo (cards)" defaultValue={values.summary} maxLength={500} />
      <Field name="about" label="Sobre a campanha" type="textarea" defaultValue={values.about} maxLength={10000} />
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Datas (horário de Brasília)</legend>
        <Field
          name="registrationStartsOn"
          label="Início das inscrições"
          type="date"
          defaultValue={values.registrationStartsOn ?? ""}
        />
        <Field
          name="registrationEndsOn"
          label="Fim das inscrições"
          type="date"
          defaultValue={values.registrationEndsOn ?? ""}
        />
        <Field name="startsOn" label="Início da campanha" type="date" defaultValue={values.startsOn} />
        <Field name="endsOn" label="Fim da campanha" type="date" defaultValue={values.endsOn} />
      </fieldset>
      <Select
        name="statusOverride"
        label="Status"
        options={STATUS_OPTIONS}
        defaultValue={values.statusOverride ?? ""}
        hint="No automático, o status muda sozinho: aguardando inscrições, inscrições abertas, encerradas, em andamento e concluída."
      />
      <Select
        name="registrationMode"
        label="Inscrição"
        options={MODE_OPTIONS}
        defaultValue={values.registrationMode ?? "internal"}
      />
      <Field
        name="registrationUrl"
        label="Link externo de inscrição"
        defaultValue={values.registrationUrl ?? ""}
        hint="Só https://. Usado no modo “link externo”."
      />
      <Field
        name="participationInfo"
        label="Orientações sobre como participar"
        type="textarea"
        defaultValue={values.participationInfo}
        maxLength={5000}
      />
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Resultados públicos</legend>
        <p className="text-sm text-slate-600 sm:col-span-2">
          Deixe vazio para contar automaticamente o que está cadastrado. Preencha quando a coordenação tiver o número
          oficial (ex.: campanhas antigas sem cadastro de equipes).
        </p>
        <Field
          name="publicTeamsCount"
          label="Equipes participantes"
          defaultValue={n(values.publicTeamsCount)}
          inputMode="numeric"
        />
        <Field
          name="publicParticipantsCount"
          label="Participantes"
          defaultValue={n(values.publicParticipantsCount)}
          inputMode="numeric"
        />
        <Field
          name="preliminaryDetectionsCount"
          label="Detecções preliminares"
          defaultValue={n(values.preliminaryDetectionsCount)}
          inputMode="numeric"
        />
        <Field
          name="provisionalDetectionsCount"
          label="Designações provisórias"
          defaultValue={n(values.provisionalDetectionsCount)}
          inputMode="numeric"
        />
      </fieldset>
      <Field
        name="resultsSummary"
        label="Resultados (texto)"
        type="textarea"
        defaultValue={values.resultsSummary}
        maxLength={5000}
        hint="Lembre: detecções preliminares não são asteroides confirmados nem descobertas oficiais."
      />
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Certificados</legend>
        <Select
          name="certificateTemplateId"
          label="Modelo de certificado"
          options={[{ value: "", label: "Modelo padrão" }, ...templates.map((t) => ({ value: t.id, label: t.name }))]}
          defaultValue={values.certificateTemplateId ?? ""}
        />
        <Field
          name="workloadHours"
          label="Carga horária (horas)"
          defaultValue={n(values.workloadHours)}
          inputMode="numeric"
        />
      </fieldset>
      <Field
        name="certificatesInfo"
        label="Texto da aba Certificados"
        type="textarea"
        defaultValue={values.certificatesInfo}
        maxLength={3000}
      />
      <Checkbox name="published" defaultChecked={values.published ?? false}>
        Publicada (aparece na página da Defesa Planetária)
      </Checkbox>
    </ActionForm>
  );
}
