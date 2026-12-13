import { ActionForm, Checkbox, Field, Hidden, Select } from "@/components/form";
import type { FormState } from "@/lib/form-state";
import { LEVEL_LABELS } from "@/modules/planetary-defense";

export function ResourceForm({
  action,
  categories,
  campaigns,
  rules,
  values,
  submitLabel,
}: {
  action: (p: FormState, fd: FormData) => Promise<FormState>;
  categories: { id: string; name: string }[];
  campaigns: { id: string; title: string }[];
  rules: { key: string; label: string; points: number }[];
  values?: {
    id: string;
    categoryId: string;
    campaignId: string | null;
    title: string;
    description: string;
    level: string;
    kind: string;
    externalUrl: string | null;
    published: boolean;
    xpRuleKey: string | null;
  };
  submitLabel: string;
}) {
  return (
    <ActionForm action={action} submitLabel={submitLabel}>
      {values ? <Hidden values={{ id: values.id }} /> : null}
      <Field name="title" label="Título" defaultValue={values?.title} maxLength={200} />
      <Field name="description" label="Descrição" type="textarea" defaultValue={values?.description} maxLength={3000} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          name="categoryId"
          label="Categoria"
          options={categories.map((c) => ({ value: c.id, label: c.name }))}
          defaultValue={values?.categoryId}
        />
        <Select
          name="level"
          label="Nível"
          options={Object.entries(LEVEL_LABELS).map(([value, label]) => ({ value, label }))}
          defaultValue={values?.level ?? "basic"}
        />
        <Select
          name="kind"
          label="Tipo"
          options={[
            { value: "file", label: "Arquivo para download" },
            { value: "link", label: "Link externo" },
          ]}
          defaultValue={values?.kind ?? "file"}
        />
        <Select
          name="campaignId"
          label="Campanha (opcional)"
          options={[
            { value: "", label: "Todas / nenhuma" },
            ...campaigns.map((c) => ({ value: c.id, label: c.title })),
          ]}
          defaultValue={values?.campaignId ?? ""}
        />
      </div>
      <Field
        name="externalUrl"
        label="Link (para o tipo link externo)"
        defaultValue={values?.externalUrl ?? ""}
        hint="Só https://."
      />
      <Select
        name="xpRuleKey"
        label="XP ao marcar como estudado"
        options={[
          { value: "", label: "Sem XP" },
          ...rules.map((r) => ({ value: r.key, label: `${r.label} (${r.points} XP)` })),
        ]}
        defaultValue={values?.xpRuleKey ?? ""}
      />
      <Checkbox name="published" defaultChecked={values?.published ?? false}>
        Publicado
      </Checkbox>
    </ActionForm>
  );
}
