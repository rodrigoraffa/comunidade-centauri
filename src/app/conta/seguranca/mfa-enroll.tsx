"use client";

import { useState, useTransition } from "react";
import { ActionForm, Field } from "@/components/form";
import { confirmMfaEnrollAction, startMfaEnrollAction, type EnrollState } from "../actions";

export function MfaEnroll() {
  const [enroll, setEnroll] = useState<EnrollState | null>(null);
  const [pending, startTransition] = useTransition();

  if (!enroll?.factorId) {
    return (
      <div className="space-y-3">
        {enroll?.message ? (
          <p role="alert" className="text-sm text-red-800">
            {enroll.message}
          </p>
        ) : null}
        <button
          type="button"
          className="btn-primary"
          disabled={pending}
          onClick={() => startTransition(async () => setEnroll(await startMfaEnrollAction()))}
        >
          {pending ? "Preparando…" : "Ativar verificação em duas etapas"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ol className="list-inside list-decimal space-y-1 text-sm">
        <li>Abra um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Aegis, 2FAS…).</li>
        <li>Leia o QR code abaixo ou digite a chave manualmente.</li>
        <li>Digite o código de 6 números que aparecer no aplicativo.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element -- QR code em data URL gerado pelo Supabase */}
      <img
        src={enroll.qrCode}
        alt="QR code para cadastrar o autenticador"
        width={180}
        height={180}
        className="rounded border"
      />
      <p className="text-sm">
        Chave manual: <code className="break-all rounded bg-slate-100 px-1">{enroll.secret}</code>
      </p>
      <ActionForm action={confirmMfaEnrollAction} submitLabel="Confirmar" successContent={null}>
        <input type="hidden" name="factorId" value={enroll.factorId} />
        <Field
          name="code"
          label="Código do aplicativo"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
        />
      </ActionForm>
    </div>
  );
}
