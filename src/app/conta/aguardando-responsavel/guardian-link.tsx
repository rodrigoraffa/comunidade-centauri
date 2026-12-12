"use client";

import { useActionState } from "react";
import { issueGuardianLinkAction, type GuardianLinkState } from "./actions";

/** Gera o link e oferece WhatsApp e e-mail para mandar ao responsável. */
export function GuardianLink({ guardianEmail }: { guardianEmail: string }) {
  const [state, action, pending] = useActionState<GuardianLinkState, FormData>(issueGuardianLinkAction, {
    status: "idle",
  });
  if (state.status === "success" && state.url) {
    const email = state.guardianEmail ?? guardianEmail;
    const text =
      "Olá! Criei uma conta na Comunidade Centauri, a rede de clubes de ciência do Clube de Astronomia Centauri. " +
      `Como tenho menos de 18 anos, preciso que você aprove. É só abrir este link e entrar ou criar sua conta com este e-mail: ${email}. ` +
      `Link: ${state.url} (vale até ${state.expiresAt}).`;
    return (
      <div role="status" className="space-y-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-emerald-950">
        <p className="font-medium">Link criado. Mande para o seu responsável:</p>
        <p className="break-all rounded bg-white p-2 font-mono text-sm">{state.url}</p>
        <p className="text-sm">Vale até {state.expiresAt}. Se gerar outro, este deixa de valer.</p>
        <p className="flex flex-wrap gap-3">
          <a
            className="btn-primary"
            href={`https://wa.me/?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Enviar pelo WhatsApp
          </a>
          <a
            className="link self-center"
            href={`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("Aprovação da minha conta na Comunidade Centauri")}&body=${encodeURIComponent(text)}`}
          >
            Enviar por e-mail
          </a>
        </p>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-2">
      {state.status === "error" ? (
        <p role="alert" className="text-sm text-red-800">
          {state.message}
        </p>
      ) : null}
      <label className="block text-sm font-medium" htmlFor="guardianEmail">
        E-mail do seu responsável
      </label>
      <input
        id="guardianEmail"
        name="guardianEmail"
        type="email"
        defaultValue={guardianEmail}
        required
        className="input w-full"
        aria-describedby="guardianEmailHint"
      />
      <p id="guardianEmailHint" className="text-xs text-slate-600">
        Se estiver errado, corrija antes de gerar o link.
      </p>
      <button type="submit" className="btn-primary" disabled={pending} aria-disabled={pending}>
        Gerar link para o responsável
      </button>
    </form>
  );
}
