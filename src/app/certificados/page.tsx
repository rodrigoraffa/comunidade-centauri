import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { normalizeCode } from "@/modules/courses";

export const metadata: Metadata = {
  title: "Validar certificado",
  description: "Confira a autenticidade de um certificado da Comunidade Centauri pelo código.",
};

export default async function VerifyPage({ searchParams }: PageProps<"/certificados">) {
  const sp = await searchParams;
  const typed = typeof sp.codigo === "string" ? sp.codigo : "";
  const code = typed ? normalizeCode(typed) : null;
  if (code) redirect(`/certificados/${code}`);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold">Validar certificado</h1>
      <p className="text-slate-700">Digite o código impresso no certificado (12 letras e números).</p>
      <form method="get" className="card space-y-3">
        {typed && !code ? (
          <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
            Código em formato inválido. Confira e tente de novo.
          </p>
        ) : null}
        <div className="space-y-1">
          <label htmlFor="codigo" className="block text-sm font-medium">
            Código de validação
          </label>
          <input
            id="codigo"
            name="codigo"
            defaultValue={typed}
            placeholder="ABCD-EFGH-JKLM"
            autoComplete="off"
            className="input font-mono uppercase"
          />
        </div>
        <button type="submit" className="btn-primary">
          Validar
        </button>
      </form>
    </div>
  );
}
