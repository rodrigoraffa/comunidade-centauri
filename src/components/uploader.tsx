"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import type { FormState } from "@/lib/form-state";

type UploadStep = { ok: true; path: string; signedUrl: string } | { ok: false; message: string };

type Status = { kind: "idle" | "busy" | "ok" | "error"; message?: string };

/**
 * Envio de arquivos: o servidor prepara um link assinado, o navegador envia
 * o arquivo direto ao armazenamento e o servidor confere o conteúdo.
 */
export function Uploader({
  accept,
  hint,
  prepare,
  confirm,
  label = "Adicionar arquivo",
}: {
  accept: string;
  hint: string;
  /** Ações do servidor já ligadas ao item (material, chamado...). */
  prepare: (fileName: string, size: number) => Promise<UploadStep>;
  confirm: (path: string, originalName: string) => Promise<FormState>;
  label?: string;
}) {
  const id = useId();
  const router = useRouter();
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  async function send(file: File) {
    setStatus({ kind: "busy", message: `Enviando ${file.name}…` });
    const prep = await prepare(file.name, file.size);
    if (!prep.ok) return setStatus({ kind: "error", message: prep.message });
    const res = await fetch(prep.signedUrl, {
      method: "PUT",
      headers: { "content-type": file.type || "application/octet-stream", "x-upsert": "false" },
      body: file,
    }).catch(() => null);
    if (!res || !res.ok)
      return setStatus({ kind: "error", message: "O envio falhou. Verifique a conexão e tente de novo." });
    setStatus({ kind: "busy", message: `Conferindo ${file.name}…` });
    const done = await confirm(prep.path, file.name);
    setStatus({ kind: done.status === "success" ? "ok" : "error", message: done.message });
    if (done.status === "success") router.refresh();
  }

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="file"
        accept={accept}
        aria-describedby={`${id}-hint`}
        disabled={status.kind === "busy"}
        className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-brand-700 file:px-3 file:py-2 file:font-semibold file:text-white"
        onChange={async (e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) await send(file);
        }}
      />
      <p id={`${id}-hint`} className="text-sm text-slate-600">
        {hint}
      </p>
      {status.message ? (
        <p
          role={status.kind === "error" ? "alert" : "status"}
          className={status.kind === "error" ? "text-sm text-red-800" : "text-sm text-emerald-800"}
        >
          {status.message}
        </p>
      ) : null}
    </div>
  );
}
