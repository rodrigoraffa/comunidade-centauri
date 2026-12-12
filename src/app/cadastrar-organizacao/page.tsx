import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, Select } from "@/components/form";
import { getDb } from "@/lib/db";
import { REQUEST_KIND_LABELS, UFS } from "@/modules/organization-requests";
import { publishedFaqs } from "@/modules/site";
import { contactAction } from "./actions";

export const metadata: Metadata = {
  title: "Cadastrar organização",
  description:
    "Clubes científicos, equipes de foguetes e robótica, grupos de estudo e escolas entram na Comunidade Centauri por solicitação, sem custo.",
};

const STEPS = [
  {
    title: "Pedido de contato",
    text: "Preencha o formulário abaixo com o nome da organização e um contato. Não precisa de conta.",
  },
  {
    title: "Formulário de cadastro",
    text: "O Clube Centauri envia ao responsável um link pessoal para o formulário completo. Para preenchê-lo, o responsável cria uma conta gratuita (maiores de 18 anos).",
  },
  {
    title: "Análise",
    text: "A administração confere as informações. Se faltar algo, pedimos ajustes pelo mesmo link.",
  },
  {
    title: "Aprovação",
    text: "A organização passa a existir na plataforma e o responsável vira administrador: convida integrantes, cria equipes e organiza as atividades.",
  },
];

export default async function RegisterOrganizationPage() {
  const faqs = await publishedFaqs(getDb(), "organizacoes");
  return (
    <div className="space-y-10">
      <header className="max-w-3xl space-y-3">
        <h1 className="text-3xl font-bold">Cadastre sua organização na Comunidade Centauri</h1>
        <p className="text-lg text-slate-700">
          Clubes científicos, equipes de foguetes e de robótica, grupos de estudo e escolas podem integrar a rede. A
          entrada não tem custo e os integrantes participam das atividades da organização sem precisar assinar nada.
        </p>
        <p className="text-sm text-slate-600">
          Categorias aceitas: {Object.values(REQUEST_KIND_LABELS).join(", ").toLowerCase()}.
        </p>
      </header>

      <section aria-labelledby="como-funciona" className="space-y-4">
        <h2 id="como-funciona" className="text-xl font-semibold">
          Como funciona
        </h2>
        <ol className="grid gap-4 md:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="card space-y-2">
              <p className="text-sm font-semibold text-brand-700">Etapa {i + 1}</p>
              <h3 className="font-semibold">{s.title}</h3>
              <p className="text-sm text-slate-700">{s.text}</p>
            </li>
          ))}
        </ol>
        <p className="text-sm text-slate-600">
          A assinatura de Membro Apoiador continua individual e pelo Instagram: fazer parte de uma organização não
          libera as áreas exclusivas.{" "}
          <Link href="/planos" className="link">
            Ver planos
          </Link>
          .
        </p>
      </section>

      <section aria-labelledby="contato" className="card max-w-2xl space-y-4">
        <h2 id="contato" className="text-xl font-semibold">
          Pedir o cadastro
        </h2>
        <ActionForm
          action={contactAction}
          submitLabel="Enviar pedido"
          successContent={
            <p className="mt-2 text-sm">Vamos responder pelo contato informado com o link do formulário de cadastro.</p>
          }
        >
          <Field name="orgName" label="Nome da organização" required maxLength={160} />
          <Field name="contactName" label="Seu nome" required autoComplete="name" maxLength={120} />
          <Field name="contactEmail" label="Seu e-mail" type="email" required autoComplete="email" maxLength={254} />
          <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
            <Field name="city" label="Cidade" maxLength={120} />
            <Select
              name="state"
              label="Estado"
              options={[{ value: "", label: "—" }, ...UFS.map((uf) => ({ value: uf, label: uf }))]}
            />
          </div>
          <Field
            name="contactMessage"
            label="Conte um pouco sobre a organização"
            type="textarea"
            maxLength={1000}
            hint="Opcional. Até 1.000 caracteres."
          />
          {/* Campo-armadilha para robôs: escondido de pessoas e de leitores de tela. */}
          <div className="hidden" aria-hidden="true">
            <label>
              Empresa
              <input type="text" name="company" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          <p className="text-sm text-slate-600">
            Usamos estes dados só para responder ao pedido. Veja a{" "}
            <Link href="/privacidade" className="link">
              política de privacidade
            </Link>
            .
          </p>
        </ActionForm>
      </section>

      {faqs.length > 0 ? (
        <section className="space-y-3" aria-labelledby="perguntas">
          <h2 id="perguntas" className="text-xl font-semibold">
            Perguntas frequentes
          </h2>
          <div className="space-y-2">
            {faqs.map((f) => (
              <details key={f.id} className="card">
                <summary className="cursor-pointer font-medium">{f.question}</summary>
                <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{f.answer}</p>
              </details>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
