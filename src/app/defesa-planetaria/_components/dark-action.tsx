"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** Botão de ação curta para os painéis escuros, com mensagem acessível do resultado. */
export function DarkAction({
  action,
  fields,
  label,
  variant = "primary",
}: {
  action: Action;
  fields: Record<string, string>;
  label: string;
  variant?: "primary" | "ghost";
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" } as FormState);
  const cls =
    variant === "primary"
      ? "bg-star-400 text-brand-900 hover:bg-star-500"
      : "border border-white/30 text-white hover:bg-white/10";
  return (
    <form action={formAction} className="inline-flex flex-wrap items-center gap-2">
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button
        type="submit"
        disabled={pending}
        className={`rounded-md px-3 py-1.5 text-sm font-semibold disabled:opacity-60 ${cls}`}
      >
        {pending ? "Enviando…" : label}
      </button>
      {state.message ? (
        <span
          role={state.status === "error" ? "alert" : "status"}
          className={state.status === "error" ? "text-sm text-red-300" : "text-sm text-emerald-300"}
        >
          {state.message}
        </span>
      ) : null}
    </form>
  );
}
