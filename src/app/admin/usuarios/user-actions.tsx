"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/form-state";
import { setPlatformRoleAction, setUserBlockedAction } from "../actions";

const ROLE_LABELS = { moderator: "Moderador", centauri_admin: "Adm. Centauri", super_admin: "Superadm." } as const;
type Role = keyof typeof ROLE_LABELS;

function Message({ state }: { state: FormState }) {
  if (!state.message) return null;
  return (
    <p
      role={state.status === "error" ? "alert" : "status"}
      className={state.status === "error" ? "text-xs text-red-800" : "text-xs text-emerald-800"}
    >
      {state.message}
    </p>
  );
}

export function BlockForm({ userId, blocked, name }: { userId: string; blocked: boolean; name: string }) {
  const [state, action, pending] = useActionState(setUserBlockedAction, { status: "idle" } as FormState);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="blocked" value={blocked ? "false" : "true"} />
      {!blocked ? (
        <>
          <label className="sr-only" htmlFor={`reason-${userId}`}>
            Motivo do bloqueio de {name}
          </label>
          <input
            id={`reason-${userId}`}
            name="reason"
            placeholder="Motivo"
            required
            maxLength={500}
            className="input w-36 py-1 text-sm"
          />
        </>
      ) : null}
      <button type="submit" disabled={pending} className={blocked ? "btn-secondary px-3 py-1.5" : "btn-danger"}>
        {blocked ? "Desbloquear" : "Bloquear"}
      </button>
      <Message state={state} />
    </form>
  );
}

export function RoleForm({ userId, roles }: { userId: string; roles: Role[] }) {
  const [state, action, pending] = useActionState(setPlatformRoleAction, { status: "idle" } as FormState);
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1">
        {(Object.keys(ROLE_LABELS) as Role[]).map((role) => {
          const has = roles.includes(role);
          return (
            <form key={role} action={action}>
              <input type="hidden" name="userId" value={userId} />
              <input type="hidden" name="role" value={role} />
              <input type="hidden" name="grant" value={has ? "false" : "true"} />
              <button
                type="submit"
                disabled={pending}
                aria-pressed={has}
                className={
                  has
                    ? "rounded-full bg-brand-700 px-2 py-0.5 text-xs font-medium text-white"
                    : "rounded-full border border-slate-400 px-2 py-0.5 text-xs text-slate-700"
                }
                title={has ? `Remover papel ${ROLE_LABELS[role]}` : `Conceder papel ${ROLE_LABELS[role]}`}
              >
                {ROLE_LABELS[role]}
              </button>
            </form>
          );
        })}
      </div>
      <Message state={state} />
    </div>
  );
}
