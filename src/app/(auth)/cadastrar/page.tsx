import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Checkbox, Field } from "@/components/form";
import { getDb } from "@/lib/db";
import { minorsSignupEnabled } from "@/modules/minors";
import { signUpAction } from "../actions";

export const metadata: Metadata = { title: "Criar conta" };

export default async function SignUpPage() {
  // D-045: com a chave ligada, quem tem menos de 18 anos vai para o cadastro com responsável.
  const minorsOpen = await minorsSignupEnabled(getDb());
  return (
    <div className="card space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Criar conta</h1>
        {minorsOpen ? (
          <p className="mt-1 text-sm text-slate-700">
            Tem menos de 18 anos?{" "}
            <Link href="/cadastrar/menor" className="link">
              Crie sua conta com a aprovação do seu responsável
            </Link>
            .
          </p>
        ) : (
          <p className="mt-1 text-sm text-slate-700">
            Nesta fase de testes, o cadastro está aberto apenas para maiores de 18 anos.
          </p>
        )}
      </div>
      <ActionForm
        action={signUpAction}
        submitLabel="Criar conta"
        successContent={
          <p className="mt-2 text-sm">Abra o link no e-mail para ativar a conta. Confira também a caixa de spam.</p>
        }
      >
        <Field name="displayName" label="Nome" autoComplete="name" required maxLength={80} />
        <Field name="email" label="E-mail" type="email" autoComplete="email" required />
        <Field
          name="password"
          label="Senha"
          type="password"
          autoComplete="new-password"
          required
          hint="Pelo menos 8 caracteres, com letras e números."
        />
        <Checkbox name="ageDeclaration" required>
          Declaro que tenho 18 anos ou mais.
        </Checkbox>
        <Checkbox name="acceptTerms" required>
          Li e aceito os{" "}
          <Link href="/termos" className="link" target="_blank">
            termos de uso
          </Link>{" "}
          e a{" "}
          <Link href="/privacidade" className="link" target="_blank">
            política de privacidade
          </Link>
          .
        </Checkbox>
      </ActionForm>
      <p className="text-sm">
        Já tem conta?{" "}
        <Link href="/entrar" className="link">
          Entrar
        </Link>
      </p>
    </div>
  );
}
