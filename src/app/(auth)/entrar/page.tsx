import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field } from "@/components/form";
import { safeNextPath } from "@/lib/redirect";
import { signInAction } from "../actions";

export const metadata: Metadata = { title: "Entrar" };

export default async function SignInPage({ searchParams }: PageProps<"/entrar">) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const linkError = params.erro === "link";
  return (
    <div className="card space-y-6">
      <h1 className="text-2xl font-bold">Entrar</h1>
      {linkError ? (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
          O link é inválido ou expirou. Entre com sua senha ou peça um novo link.
        </p>
      ) : null}
      <ActionForm action={signInAction} submitLabel="Entrar">
        <input type="hidden" name="next" value={next} />
        <Field name="email" label="E-mail" type="email" autoComplete="email" required />
        <Field name="password" label="Senha" type="password" autoComplete="current-password" required />
      </ActionForm>
      <div className="flex flex-col gap-2 text-sm">
        <Link href="/recuperar-senha" className="link">
          Esqueci minha senha
        </Link>
        <p>
          Ainda não tem conta?{" "}
          <Link href="/cadastrar" className="link">
            Criar conta
          </Link>
        </p>
      </div>
    </div>
  );
}
