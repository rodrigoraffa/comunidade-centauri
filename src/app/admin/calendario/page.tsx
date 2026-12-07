import type { Metadata } from "next";
import { ActionForm, Field, Select } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { EVENT_KIND_LABELS, listCalendarEventsForAdmin } from "@/modules/calendar";
import { createCalendarEventAction, toggleCalendarEventAction } from "./actions";

export const metadata: Metadata = { title: "Calendário" };

export default async function AdminCalendarPage() {
  const actor = await requireAdmin("calendar.manage");
  const events = await listCalendarEventsForAdmin(getDb(), actor);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Calendário</h1>
      <p className="text-sm text-slate-700">
        Fases da Lua, eclipses, estações, oposições, elongações, aproximações e chuvas de meteoros são calculados
        automaticamente. Aqui você cadastra observações públicas e eventos da comunidade.
      </p>
      <section className="card space-y-3" aria-labelledby="novo">
        <h2 id="novo" className="font-semibold">
          Novo evento
        </h2>
        <ActionForm action={createCalendarEventAction} submitLabel="Cadastrar">
          <Select
            name="kind"
            label="Tipo"
            options={Object.entries(EVENT_KIND_LABELS).map(([value, label]) => ({ value, label }))}
            defaultValue="observation"
          />
          <Field name="title" label="Título" required maxLength={160} />
          <Field name="startsAt" label="Início (horário de Brasília)" type="datetime-local" required />
          <Field name="endsAt" label="Fim (opcional)" type="datetime-local" />
          <Field name="locationNote" label="Local" maxLength={200} hint="Ex.: Planetário de São Paulo, ou on-line." />
          <Field name="description" label="Descrição" type="textarea" maxLength={2000} />
        </ActionForm>
      </section>
      <section className="space-y-2" aria-labelledby="cadastrados">
        <h2 id="cadastrados" className="font-semibold">
          Eventos cadastrados
        </h2>
        {events.length === 0 ? (
          <p className="text-sm text-slate-700">Nenhum.</p>
        ) : (
          <ul className="divide-y rounded-xl border border-slate-200 bg-white text-sm">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span>
                  {e.startsAt.toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                    dateStyle: "short",
                    timeStyle: "short",
                  })}{" "}
                  · {e.title} · {EVENT_KIND_LABELS[e.kind]}
                  {e.hidden ? " · oculto" : ""}
                </span>
                <InlineAction
                  action={toggleCalendarEventAction}
                  fields={{ id: e.id, hidden: e.hidden ? "false" : "true" }}
                  label={e.hidden ? "Mostrar" : "Ocultar"}
                  variant={e.hidden ? "secondary" : "danger"}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
