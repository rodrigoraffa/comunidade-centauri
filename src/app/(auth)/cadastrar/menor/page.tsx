import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Checkbox, Field } from "@/components/form";
import { getDb } from "@/lib/db";
import { minorsSignupConfig } from "@/modules/minors";
import { signUpMinorAction } from "../../actions";

export const metadata: Metadata = { title: "Criar conta (menores de 18 anos)" };

/** D-045: cadastro de menores com aprovação do responsável (só com a chave ligada). */
export default async function MinorSignUpPage() {
  const config = await minorsSignupConfig(getDb());
  if (!config.enabled || config.minAge >= 18) {
    return (
      <div className="card space-y-3">
        <h1 className="text-2xl font-bold">Cadastro para menores de 18 anos</h1>
        <p className="text-slate-700">
          O cadastro de menores de 18 anos ainda não está aberto. Por enquanto, só maiores de 18 podem criar conta.
        </p>
        <Link href="/cadastrar" className="link">
          Voltar ao cadastro
        </Link>
      </div>
    );
  }
  return (
    <div className="card space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Criar conta (menores de 18 anos)</h1>
        {config.minAge > 0 ? (
          <p className="text-sm font-medium">Por enquanto, o cadastro é para quem tem {config.minAge} anos ou mais.</p>
        ) : null}
        <p className="text-sm text-slate-700">
          A Comunidade Centauri é um lugar para aprender ciência com outras pessoas. Para usar, combine com quem cuida
          de você: um dos seus pais ou responsável precisa aprovar sua conta. Aqui você usa um apelido, seu perfil fica
          escondido e ninguém vê seus dados. Você pode ler os fóruns, ver os conteúdos, baixar materiais, acompanhar o
          calendário e fazer cursos, mas ainda não publica nos fóruns.
        </p>
        <p className="text-sm text-slate-700">
          Se algo te deixar desconfortável, use o botão Denunciar ou conte para seu responsável. Seus dados são usados
          só para a sua conta funcionar, nunca para propaganda.
        </p>
      </div>
      <ActionForm
        action={signUpMinorAction}
        submitLabel="Criar conta"
        successContent={
          <p className="mt-2 text-sm">
            Abra o link no seu e-mail para confirmar. Depois entre na conta para pegar o link que você vai mandar ao seu
            responsável.
          </p>
        }
      >
        <Field
          name="displayName"
          label="Apelido ou primeiro nome"
          hint="É o que as outras pessoas vão ver. Não use seu nome completo."
          required
          maxLength={80}
        />
        <Field name="email" label="Seu e-mail" type="email" autoComplete="email" required />
        <Field
          name="password"
          label="Senha"
          type="password"
          autoComplete="new-password"
          required
          hint="Pelo menos 8 caracteres, com letras e números."
        />
        <Field name="birthDate" label="Data de nascimento" type="date" required />
        <Field
          name="guardianEmail"
          label="E-mail do seu pai, mãe ou responsável"
          type="email"
          required
          hint="Seu responsável vai precisar entrar com este e-mail para aprovar sua conta."
        />
        <Checkbox name="acceptTerms" required>
          Li com meu responsável os{" "}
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
        Tem 18 anos ou mais?{" "}
        <Link href="/cadastrar" className="link">
          Use o cadastro comum
        </Link>
      </p>
    </div>
  );
}
