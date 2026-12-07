import { ActionForm, Field, Hidden, Select } from "@/components/form";
import type { FormState } from "@/lib/form-state";
import { ACCESS_LABELS, SUGGESTED_LICENSES } from "@/modules/library";

type Values = {
  id?: string;
  kind: "library" | "maker";
  title?: string;
  summary?: string;
  body?: string | null;
  billOfMaterials?: string | null;
  categoryId?: string | null;
  educationLevel?: string | null;
  olympiad?: string | null;
  tags?: string[];
  access?: keyof typeof ACCESS_LABELS;
  authorCredit?: string;
  license?: string;
  videoUrl?: string | null;
};

/** Formulário de material (criar e editar). Só a administração escolhe "exclusivo para filiados". */
export function MaterialForm({
  action,
  submitLabel,
  values,
  categories,
  isEditor,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  submitLabel: string;
  values: Values;
  categories: { id: string; name: string }[];
  isEditor: boolean;
}) {
  const accessOptions = Object.entries(ACCESS_LABELS)
    .filter(([v]) => isEditor || v !== "affiliates")
    .map(([value, label]) => ({ value, label }));
  return (
    <ActionForm action={action} submitLabel={submitLabel}>
      <Hidden values={values.id ? { id: values.id, kind: values.kind } : { kind: values.kind }} />
      <Field name="title" label="Título" required maxLength={160} defaultValue={values.title} />
      <Field
        name="summary"
        label="Resumo"
        type="textarea"
        required
        maxLength={600}
        defaultValue={values.summary}
        hint="Aparece no catálogo. Até 600 caracteres."
      />
      <Select
        name="categoryId"
        label="Área"
        defaultValue={values.categoryId ?? ""}
        options={[{ value: "", label: "Escolha uma área" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
      />
      <Field
        name="body"
        label={values.kind === "maker" ? "Passo a passo (instruções de montagem)" : "Descrição completa"}
        type="textarea"
        maxLength={20000}
        defaultValue={values.body ?? ""}
      />
      {values.kind === "maker" ? (
        <Field
          name="billOfMaterials"
          label="Lista de materiais"
          type="textarea"
          maxLength={5000}
          defaultValue={values.billOfMaterials ?? ""}
          hint="Um item por linha."
        />
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="educationLevel"
          label="Nível escolar"
          maxLength={80}
          defaultValue={values.educationLevel ?? ""}
          hint="Ex.: ensino fundamental II, ensino médio."
        />
        <Field
          name="olympiad"
          label="Olimpíada relacionada"
          maxLength={80}
          defaultValue={values.olympiad ?? ""}
          hint="Ex.: OBA, OBMEP, MOBFOG."
        />
      </div>
      <Field
        name="tags"
        label="Temas"
        maxLength={600}
        defaultValue={(values.tags ?? []).join(", ")}
        hint="Separados por vírgula. Até 15."
      />
      <Field
        name="videoUrl"
        label="Vídeo (link do YouTube)"
        type="url"
        defaultValue={values.videoUrl ?? ""}
        hint="Vídeos não são enviados como arquivo: publique no YouTube e cole o link."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="authorCredit" label="Autoria" required maxLength={200} defaultValue={values.authorCredit} />
        <Field
          name="license"
          label="Licença de uso"
          required
          maxLength={120}
          defaultValue={values.license ?? SUGGESTED_LICENSES[0]}
          hint={`Sugestões: ${SUGGESTED_LICENSES.slice(0, 4).join(", ")}.`}
        />
      </div>
      <Select
        name="access"
        label="Quem pode baixar"
        defaultValue={values.access ?? "public"}
        options={accessOptions}
        hint={isEditor ? undefined : "A equipe Centauri pode ajustar o acesso na revisão."}
      />
    </ActionForm>
  );
}
