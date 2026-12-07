"use client";

import { useActionState, useId } from "react";
import type { FormState } from "@/lib/form-state";
import { editPostAction } from "../../actions";

/** Edição da própria mensagem, recolhida num <details>. */
export function EditPost({ postId, body }: { postId: string; body: string }) {
  const [state, action, pending] = useActionState(editPostAction, { status: "idle" } as FormState);
  const id = useId();
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-slate-700 underline underline-offset-2">Editar</summary>
      <form action={action} className="mt-2 space-y-2">
        <input type="hidden" name="postId" value={postId} />
        <label htmlFor={id} className="sr-only">
          Texto da mensagem
        </label>
        <textarea id={id} name="body" defaultValue={body} maxLength={10000} rows={4} className="input" required />
        <button type="submit" disabled={pending} className="btn-secondary px-3 py-1.5">
          {pending ? "Salvando…" : "Salvar edição"}
        </button>
        {state.message ? (
          <p
            role={state.status === "error" ? "alert" : "status"}
            className={state.status === "error" ? "text-red-800" : "text-emerald-800"}
          >
            {state.message}
          </p>
        ) : null}
      </form>
    </details>
  );
}
