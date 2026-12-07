import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/form";
import { redirect } from "next/navigation";
import { getAssuranceLevel, requireUser } from "@/modules/accounts/session";
import { updatePasswordAction } from "../actions";

export const metadata: Metadata = { title: "Nova senha" };

export default async function ResetPasswordPage() {
  await requireUser("/redefinir-senha");
  // Quem tem 2FA precisa confirmar o código antes de trocar a senha.
  const aal = await getAssuranceLevel();
  if (aal.next === "aal2" && aal.current !== "aal2") redirect("/entrar/verificacao?next=/redefinir-senha");
  return (
    <div className="card space-y-6">
      <h1 className="text-2xl font-bold">Criar nova senha</h1>
      <ActionForm action={updatePasswordAction} submitLabel="Salvar senha">
        <Field
          name="password"
          label="Nova senha"
          type="password"
          autoComplete="new-password"
          required
          hint="Pelo menos 8 caracteres, com letras e números."
        />
        <Field name="confirm" label="Repita a nova senha" type="password" autoComplete="new-password" required />
      </ActionForm>
    </div>
  );
}
