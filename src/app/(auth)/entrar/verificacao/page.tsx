import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/form";
import { safeNextPath } from "@/lib/redirect";
import { requireUser } from "@/modules/accounts/session";
import { verifyMfaAction } from "../../actions";

export const metadata: Metadata = { title: "Verificação em duas etapas" };

export default async function MfaVerifyPage({ searchParams }: PageProps<"/entrar/verificacao">) {
  const next = safeNextPath((await searchParams).next);
  await requireUser(`/entrar/verificacao?next=${encodeURIComponent(next)}`);
  return (
    <div className="card space-y-6">
      <h1 className="text-2xl font-bold">Verificação em duas etapas</h1>
      <p className="text-slate-700">Abra o aplicativo autenticador e digite o código de 6 números.</p>
      <ActionForm action={verifyMfaAction} submitLabel="Verificar">
        <input type="hidden" name="next" value={next} />
        <Field name="code" label="Código" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
      </ActionForm>
    </div>
  );
}
