"use client";

import { useActionState, useId } from "react";
import { createInvitationAction, type InviteState } from "@/app/o/actions";

/** Formulário de convite; mostra o link gerado para o gestor copiar e enviar. */
export function InviteForm({
  organizationId,
  roles,
}: {
  organizationId: string;
  roles: { value: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(createInvitationAction, { status: "idle" } as InviteState);
  const id = useId();
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="organizationId" value={organizationId} />
      <div className="space-y-1">
        <label htmlFor={`${id}-email`} className="block text-sm font-medium">
          E-mail da pessoa convidada
        </label>
        <input id={`${id}-email`} name="email" type="email" required className="input" autoComplete="off" />
        {state.fieldErrors?.email ? <p className="text-sm text-red-700">{state.fieldErrors.email.join(" ")}</p> : null}
      </div>
      <div className="space-y-1">
        <label htmlFor={`${id}-role`} className="block text-sm font-medium">
          Papel
        </label>
        <select id={`${id}-role`} name="role" className="input" defaultValue="member">
          {roles.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? "Criando…" : "Criar convite"}
      </button>
      {state.message ? (
        <div
          role={state.status === "error" ? "alert" : "status"}
          className={
            state.status === "error"
              ? "rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
              : "space-y-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-950"
          }
        >
          <p>{state.message}</p>
          {state.link ? (
            <>
              <label htmlFor={`${id}-link`} className="block font-medium">
                Link do convite
              </label>
              <input id={`${id}-link`} readOnly value={`${origin}${state.link}`} className="input font-mono text-xs" />
            </>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
