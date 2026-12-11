import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Checkbox, Field, Hidden } from "@/components/form";
import { getSessionUserId } from "@/modules/accounts/session";
import { signUpAction } from "../../(auth)/actions";

export const metadata: Metadata = { title: "Criar conta de Membro Apoiador" };

/**
 * Entrada de quem acabou de assinar no Instagram (D-039): cria a conta e guarda o @,
 * que aparece preenchido no pedido em /apoiador. O acesso só vem com a aprovação.
 */
export default async function SupporterSignUpPage() {
  if (await getSessionUserId()) redirect("/apoiador");
  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div className="card space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Bem-vindo, Membro Apoiador</h1>
          <p className="mt-1 text-sm text-slate-700">
            Obrigado por assinar o Clube no Instagram. Crie sua conta na Comunidade Centauri para vincular a assinatura.
            Nesta fase de testes, o cadastro está aberto apenas para maiores de 18 anos.
          </p>
        </div>
        <ActionForm
          action={signUpAction}
          submitLabel="Criar conta"
          successContent={
            <p className="mt-2 text-sm">
              Abra o link no e-mail para ativar a conta. Depois disso, você volta para a página do apoiador para
              confirmar o seu @ e receber o código de verificação.
            </p>
          }
        >
          <Hidden values={{ supporterEntry: "1" }} />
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
          <Field
            name="instagramUsername"
            label="Seu @ do Instagram"
            maxLength={60}
            hint="O perfil que assinou o Clube. Nunca pedimos a senha do Instagram."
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
          <Link href="/entrar?next=/apoiador" className="link">
            Entrar
          </Link>
        </p>
      </div>
    </div>
  );
}
