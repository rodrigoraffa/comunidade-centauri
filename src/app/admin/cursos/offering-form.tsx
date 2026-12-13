import { ActionForm, Checkbox, Field, Hidden, Select } from "@/components/form";
import type { FormState } from "@/lib/form-state";
import { FORMAT_LABELS, KIND_LABELS, toLocalInput } from "@/modules/courses";

type Values = Partial<{
  id: string;
  kind: "course" | "event";
  title: string;
  slug: string;
  summary: string;
  description: string;
  format: "online" | "in_person" | "hybrid";
  location: string | null;
  startsAt: Date;
  endsAt: Date;
  workloadHours: number;
  seats: number | null;
  registrationClosesAt: Date | null;
  priceCents: number;
  affiliatePriceCents: number | null;
  externalUrl: string | null;
  certificate: boolean;
  audience: "public" | "registered" | "supporters";
  minAttendancePct: number;
  approvedAt: Date | null;
}>;

const reais = (c: number | null | undefined) =>
  c === null || c === undefined ? "" : (c / 100).toFixed(2).replace(".", ",");

export function OfferingForm({
  action,
  submitLabel,
  values = {},
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  submitLabel: string;
  values?: Values;
}) {
  const locked = Boolean(values.approvedAt);
  return (
    <ActionForm action={action} submitLabel={submitLabel}>
      {values.id ? <Hidden values={{ id: values.id }} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          name="kind"
          label="Tipo"
          defaultValue={values.kind ?? "course"}
          options={Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label }))}
        />
        <Select
          name="format"
          label="Formato"
          defaultValue={values.format ?? "online"}
          options={Object.entries(FORMAT_LABELS).map(([value, label]) => ({ value, label }))}
        />
      </div>
      <Field name="title" label="Título" required maxLength={140} defaultValue={values.title} />
      <Field
        name="slug"
        label="Endereço da página"
        maxLength={80}
        defaultValue={values.slug}
        hint="Deixe em branco para gerar a partir do título. Ex.: astronomia-para-professores"
      />
      <Field name="summary" label="Resumo" required maxLength={300} defaultValue={values.summary} />
      <Field
        name="description"
        label="Apresentação"
        type="textarea"
        maxLength={10000}
        defaultValue={values.description}
      />
      <Field
        name="location"
        label="Local"
        maxLength={300}
        defaultValue={values.location ?? ""}
        hint="Obrigatório para presencial e híbrido."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="startsAt"
          label="Início (horário de Brasília)"
          type="datetime-local"
          required
          defaultValue={toLocalInput(values.startsAt)}
        />
        <Field
          name="endsAt"
          label="Término (horário de Brasília)"
          type="datetime-local"
          required
          defaultValue={toLocalInput(values.endsAt)}
        />
        <Field
          name="registrationClosesAt"
          label="Inscrições até (opcional)"
          type="datetime-local"
          defaultValue={toLocalInput(values.registrationClosesAt)}
        />
        <Field
          name="seats"
          label="Vagas (em branco = sem limite)"
          type="number"
          defaultValue={values.seats ? String(values.seats) : ""}
        />
        <Field
          name="workloadHours"
          label="Carga horária (horas)"
          type="number"
          required
          defaultValue={String(values.workloadHours ?? 0)}
        />
        <Field
          name="minAttendancePct"
          label="Frequência mínima para certificado (%)"
          type="number"
          defaultValue={String(values.minAttendancePct ?? 75)}
        />
        <Field
          name="price"
          label="Valor (R$)"
          defaultValue={reais(values.priceCents ?? 0)}
          hint={
            locked
              ? "Preço aprovado: não pode mudar."
              : "0 = gratuito. Oferta paga só é publicada depois da aprovação do superadministrador."
          }
        />
        <Field
          name="affiliatePrice"
          label="Valor para filiados (R$, opcional)"
          defaultValue={reais(values.affiliatePriceCents)}
          hint="Condição especial para quem tem filiação ativa. 0 = gratuito para filiados."
        />
      </div>
      <Field
        name="externalUrl"
        label="Link de inscrição externa (opcional)"
        type="url"
        maxLength={500}
        defaultValue={values.externalUrl ?? ""}
        hint="Para cursos vendidos fora do site, como na Hotmart. Preenchido, a página mostra um botão para este link e a inscrição pelo site fica desligada. O valor acima fica só como informação."
      />
      <Checkbox name="certificate" defaultChecked={values.certificate}>
        Emite certificado
      </Checkbox>
      <Checkbox name="exclusive" defaultChecked={values.audience === "supporters"}>
        Inscrição exclusiva para Membros Apoiadores
      </Checkbox>
    </ActionForm>
  );
}
