"use client";

import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/**
 * Botão de ação curta (aprovar, remover, marcar como lida...) com campos ocultos
 * e mensagem acessível do resultado. Campos extras podem vir em `children`.
 */
export function InlineAction({
  action,
  fields,
  label,
  variant = "secondary",
  children,
  className,
}: {
  action: Action;
  fields: Record<string, string>;
  label: string;
  variant?: "primary" | "secondary" | "danger";
  children?: ReactNode;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" } as FormState);
  const btn = variant === "primary" ? "btn-primary" : variant === "danger" ? "btn-danger" : "btn-secondary";
  return (
    <form action={formAction} className={className ?? "inline-flex flex-wrap items-center gap-2"}>
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      <button type="submit" disabled={pending} className={`${btn} px-3 py-1.5`}>
        {pending ? "Enviando…" : label}
      </button>
      {state.message ? (
        <span
          role={state.status === "error" ? "alert" : "status"}
          className={state.status === "error" ? "text-sm text-red-800" : "text-sm text-emerald-800"}
        >
          {state.message}
        </span>
      ) : null}
    </form>
  );
}
