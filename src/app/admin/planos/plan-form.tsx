import { ActionForm, Checkbox, Field, Hidden, Select } from "@/components/form";
import type { FormState } from "@/lib/form-state";
import { MODALITY_LABELS, type Modality } from "@/modules/affiliations";

type Values = {
  id?: string;
  modality?: Modality;
  name?: string;
  description?: string;
  benefits?: string[];
  priceCents?: number;
  durationMonths?: number;
  grantsExclusiveMaterials?: boolean;
  grantsPrivateForums?: boolean;
  channel?: "internal" | "instagram";
  grantsSupporterArea?: boolean;
};

export function PlanForm({
  action,
  submitLabel,
  values = {},
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  submitLabel: string;
  values?: Values;
}) {
  return (
    <ActionForm action={action} submitLabel={submitLabel}>
      {values.id ? <Hidden values={{ id: values.id }} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          name="modality"
          label="Modalidade"
          defaultValue={values.modality ?? "individual"}
          options={(Object.keys(MODALITY_LABELS) as Modality[]).map((m) => ({ value: m, label: MODALITY_LABELS[m] }))}
        />
        <Select
          name="channel"
          label="Onde é vendido"
          defaultValue={values.channel ?? "internal"}
          options={[
            { value: "internal", label: "No site" },
            { value: "instagram", label: "Assinatura do Instagram" },
          ]}
        />
        <Field name="name" label="Nome do plano" required maxLength={80} defaultValue={values.name} />
        <Field
          name="price"
          label="Valor (R$)"
          required
          inputMode="text"
          defaultValue={values.priceCents !== undefined ? (values.priceCents / 100).toFixed(2).replace(".", ",") : ""}
          hint="Ex.: 120,00. Só vale depois da aprovação do superadministrador. Plano do Instagram: 0,00 (a cobrança é lá)."
        />
        <Field
          name="durationMonths"
          label="Duração (meses)"
          type="number"
          required
          defaultValue={String(values.durationMonths ?? 12)}
          hint="Filiação institucional: 12 meses (Documento Mestre)."
        />
      </div>
      <Field name="description" label="Descrição" type="textarea" maxLength={2000} defaultValue={values.description} />
      <Field
        name="benefits"
        label="Benefícios (um por linha)"
        type="textarea"
        maxLength={4200}
        defaultValue={(values.benefits ?? []).join("\n")}
      />
      <Checkbox name="grantsExclusiveMaterials" defaultChecked={values.grantsExclusiveMaterials}>
        Dá acesso aos materiais exclusivos para filiados
      </Checkbox>
      <Checkbox name="grantsPrivateForums" defaultChecked={values.grantsPrivateForums}>
        Permite criar fóruns privados (escolas e grupos)
      </Checkbox>
      <Checkbox name="grantsSupporterArea" defaultChecked={values.grantsSupporterArea}>
        Libera a área do Membro Apoiador (só planos individuais)
      </Checkbox>
    </ActionForm>
  );
}
