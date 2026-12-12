import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Checkbox, Field, Hidden, Select } from "@/components/form";
import { getDb } from "@/lib/db";
import { getCurrentActor, getSessionEmail } from "@/modules/accounts/session";
import { AGE_BAND_LABELS, getConsentRequest, RELATIONSHIP_LABELS } from "@/modules/minors";
import { guardianDecisionAction } from "./actions";

export const metadata: Metadata = { title: "Autorização do responsável", robots: { index: false } };

const RELATIONSHIP_OPTIONS = Object.entries(RELATIONSHIP_LABELS).map(([value, label]) => ({ value, label }));

/**
 * D-045: o responsável abre o link enviado pelo menor, entra com o e-mail informado
 * e aprova ou recusa. Texto: rascunho para revisão jurídica (versão no módulo minors).
 */
export default async function GuardianConsentPage({ params }: PageProps<"/responsavel/[token]">) {
  const { token } = await params;
  const request = await getConsentRequest(getDb(), token);
  if (!request || !request.valid) {
    return (
      <div className="card mx-auto max-w-lg space-y-2">
        <h1 className="text-xl font-bold">Link indisponível</h1>
        <p>Este link não existe, já foi usado ou venceu. Peça ao menor para gerar um novo na conta dele.</p>
      </div>
    );
  }
  const actor = await getCurrentActor();
  const sessionEmail = actor.userId ? await getSessionEmail() : null;
  const name = request.displayName;
  const birth = new Date(`${request.birthDate}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC" });
  const sameEmail = !!sessionEmail && sessionEmail.toLowerCase() === request.guardianEmail.toLowerCase();
  const next = encodeURIComponent(`/responsavel/${token}`);

  return (
    <div className="card mx-auto max-w-2xl space-y-5">
      <h1 className="text-2xl font-bold">Autorização para a conta de {name} na Comunidade Centauri</h1>
      <p>{name} criou uma conta e informou você como responsável. A conta só vai funcionar se você aprovar.</p>
      <section className="space-y-2">
        <h2 className="font-semibold">O que é a Comunidade Centauri</h2>
        <p className="text-sm">
          Uma plataforma gratuita do Clube de Astronomia Centauri para estudantes, professores e clubes de ciência, com
          fóruns moderados, biblioteca, cursos e projetos.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">O que coletamos de {name}</h2>
        <p className="text-sm">
          Apelido, e-mail, senha cifrada, data de nascimento informada ({birth}, faixa:{" "}
          {AGE_BAND_LABELS[request.ageBand]}) e o seu e-mail. Se {name} quiser, também município, biografia,
          participação em escolas e clubes e o que publicar nos fóruns.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Como protegemos</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>perfil sempre oculto, só o apelido aparece;</li>
          <li>sem mensagens privadas entre usuários;</li>
          <li>sem anúncios, sem venda de dados e sem perfis de comportamento;</li>
          <li>
            modo leitor: {name} lê fóruns e conteúdos, baixa materiais e faz cursos, mas não publica nem cria nada;
          </li>
          <li>botão de denúncia em todo conteúdo;</li>
          <li>sem compras dentro da Plataforma.</li>
        </ul>
        <p className="text-sm">
          Depois, você pode ver a conta no painel do responsável, retirar esta autorização a qualquer momento (a conta
          para na hora) e pedir acesso, correção ou exclusão dos dados. Leia os{" "}
          <Link href="/termos" className="link" target="_blank">
            termos de uso
          </Link>{" "}
          e a{" "}
          <Link href="/privacidade" className="link" target="_blank">
            política de privacidade
          </Link>
          .
        </p>
      </section>

      {!actor.userId ? (
        <div className="space-y-2 rounded-lg border border-slate-200 p-4">
          <p className="text-sm">
            Para decidir, entre com a sua conta usando o e-mail que {name} informou. Se ainda não tem conta, crie uma
            com esse e-mail, confirme o e-mail e abra este link de novo.
          </p>
          <p className="flex flex-wrap gap-3">
            <Link href={`/entrar?next=${next}`} className="btn-primary">
              Entrar
            </Link>
            <Link href="/cadastrar" className="link self-center">
              Criar conta de adulto
            </Link>
          </p>
        </div>
      ) : !sameEmail ? (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
          Você entrou com outro e-mail. Para decidir, saia e entre com a conta do e-mail que {name} informou como
          responsável.
        </p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-[2fr_1fr]">
          <ActionForm action={guardianDecisionAction} submitLabel="Aprovar a conta">
            <Hidden values={{ token, decision: "approve" }} />
            <Field name="guardianName" label="Seu nome completo" autoComplete="name" required maxLength={120} />
            <Select name="relationship" label="Parentesco" options={RELATIONSHIP_OPTIONS} required />
            <Checkbox name="birthDateConfirmed" required>
              A data de nascimento de {name} é {birth}.
            </Checkbox>
            <Checkbox name="declaration" required>
              Declaro que sou mãe, pai ou responsável legal de {name} e que a data de nascimento informada está correta.
            </Checkbox>
            <Checkbox name="consent" required>
              Li os Termos de Uso e a Política de Privacidade e autorizo, de forma específica, o tratamento dos dados de{" "}
              {name} descrito acima, nos termos do art. 14, §1º, da LGPD.
            </Checkbox>
          </ActionForm>
          <ActionForm action={guardianDecisionAction} submitLabel="Não aprovar">
            <Hidden values={{ token, decision: "decline" }} />
            <p className="text-sm text-slate-700">Se não aprovar, a conta continua parada.</p>
          </ActionForm>
        </div>
      )}
    </div>
  );
}
