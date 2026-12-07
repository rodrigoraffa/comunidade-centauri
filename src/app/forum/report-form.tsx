"use client";

import { useActionState, useId } from "react";
import type { FormState } from "@/lib/form-state";
import { REPORT_REASON_LABELS } from "@/modules/moderation/rules";
import { reportAction } from "./actions";

/** Denúncia: fica recolhida num <details> (funciona sem JavaScript). */
export function ReportForm({
  targetType,
  targetId,
  label = "Denunciar",
}: {
  targetType: "post" | "topic" | "organization";
  targetId: string;
  label?: string;
}) {
  const [state, action, pending] = useActionState(reportAction, { status: "idle" } as FormState);
  const id = useId();
  if (state.status === "success") {
    return (
      <p role="status" className="text-sm text-emerald-800">
        {state.message}
      </p>
    );
  }
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-slate-700 underline underline-offset-2">{label}</summary>
      <form action={action} className="mt-2 space-y-2 rounded-md border border-slate-200 p-3">
        <input type="hidden" name="targetType" value={targetType} />
        <input type="hidden" name="targetId" value={targetId} />
        <div className="space-y-1">
          <label htmlFor={`${id}-reason`} className="block font-medium">
            Motivo
          </label>
          <select id={`${id}-reason`} name="reason" className="input" required defaultValue="">
            <option value="" disabled>
              Escolha um motivo
            </option>
            {Object.entries(REPORT_REASON_LABELS).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-details`} className="block font-medium">
            Detalhes (opcional)
          </label>
          <textarea id={`${id}-details`} name="details" maxLength={1000} rows={2} className="input" />
        </div>
        <p className="text-slate-600">
          Risco a criança ou adolescente, ameaça ou dados pessoais: o conteúdo sai do ar na hora.
        </p>
        <button type="submit" disabled={pending} className="btn-danger">
          {pending ? "Enviando…" : "Enviar denúncia"}
        </button>
        {state.status === "error" ? (
          <p role="alert" className="text-red-800">
            {state.message}
          </p>
        ) : null}
      </form>
    </details>
  );
}
