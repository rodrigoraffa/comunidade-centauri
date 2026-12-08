import type { Metadata } from "next";
import { ActionForm, Field, Select } from "@/components/form";
import { requireUser } from "@/modules/accounts/session";
import { CATEGORY_LABELS, type TicketCategory } from "@/modules/support";
import { createTicketAction } from "../actions";

export const metadata: Metadata = { title: "Abrir chamado", robots: { index: false } };

export default async function NewTicketPage({ searchParams }: PageProps<"/suporte/novo">) {
  await requireUser("/suporte/novo");
  const sp = await searchParams;
  const preset = typeof sp.categoria === "string" && sp.categoria in CATEGORY_LABELS ? sp.categoria : "platform";
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Abrir chamado</h1>
      <p className="text-slate-700">
        Não escreva senhas nem dados de cartão. Depois de abrir, você pode anexar PDF ou imagens (até 10 MB).
      </p>
      <section className="card">
        <ActionForm action={createTicketAction} submitLabel="Abrir chamado">
          <Select
            name="category"
            label="Categoria"
            defaultValue={preset}
            options={(Object.keys(CATEGORY_LABELS) as TicketCategory[]).map((c) => ({
              value: c,
              label: CATEGORY_LABELS[c],
            }))}
          />
          <Field name="subject" label="Assunto" required maxLength={160} />
          <Field name="body" label="Descrição" type="textarea" required maxLength={8000} />
        </ActionForm>
      </section>
    </div>
  );
}
