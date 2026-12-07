import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field } from "@/components/form";
import { requestPasswordResetAction } from "../actions";

export const metadata: Metadata = { title: "Recuperar senha" };

export default function ForgotPasswordPage() {
  return (
    <div className="card space-y-6">
      <h1 className="text-2xl font-bold">Recuperar senha</h1>
      <p className="text-slate-700">Informe seu e-mail. Enviaremos um link para você criar uma nova senha.</p>
      <ActionForm action={requestPasswordResetAction} submitLabel="Enviar link" successContent={null}>
        <Field name="email" label="E-mail" type="email" autoComplete="email" required />
      </ActionForm>
      <Link href="/entrar" className="link text-sm">
        Voltar para o login
      </Link>
    </div>
  );
}
