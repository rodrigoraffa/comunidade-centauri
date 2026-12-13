import type { Metadata } from "next";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { ActionForm, CheckboxGroup, Field, Select } from "@/components/form";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import {
  AGE_RANGES,
  AREAS,
  EXPERIENCE,
  GOALS,
  INFRASTRUCTURE,
  INSTITUTION_TYPES,
  INTEREST_LEVELS,
  listMyWizardSessions,
  PARTICIPANTS,
  RESOURCES,
  SCHOOL_LEVELS,
  TEACHER_AVAILABILITY,
} from "@/modules/wizard";
import { createWizardAction } from "./actions";

export const metadata: Metadata = {
  title: "Crie seu clube de astronomia",
  description:
    "Responda algumas perguntas e receba um plano completo para criar o clube de astronomia ou de ciências da sua escola ou grupo.",
};

const opts = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));
const withEmpty = (o: Record<string, string>) => [{ value: "", label: "Escolha uma opção" }, ...opts(o)];
const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "medium" });

const STEPS = [
  { title: "Conte sobre o seu grupo", text: "Quem participa, que recursos vocês têm e o que querem alcançar." },
  {
    title: "Receba o seu plano",
    text: "Ele é montado na hora, com regras da equipe Centauri, a partir das respostas.",
  },
  { title: "Tire o clube do papel", text: "Baixe em PDF, apresente na escola e comece os encontros." },
];

const DELIVERABLES: { title: string; text: string; icon: IconName }[] = [
  { title: "Diagnóstico", text: "Pontos fortes e de atenção do seu grupo.", icon: "target" },
  { title: "Organização", text: "Como dividir papéis e manter o clube vivo.", icon: "users" },
  { title: "Atividades", text: "Observações, oficinas e práticas para começar.", icon: "telescope" },
  { title: "Materiais", text: "Indicações da Biblioteca e do Centauri Makers.", icon: "book" },
  { title: "Projetos", text: "Ideias para mostrar o clube à comunidade.", icon: "sparkles" },
  { title: "Cronograma", text: "Frequência dos encontros e os primeiros meses.", icon: "calendar" },
  { title: "Plano de implantação", text: "Etapas para apresentar e oficializar o clube.", icon: "rocket" },
  { title: "Relatório em PDF", text: "Pronto para mostrar à direção ou ao grupo.", icon: "download" },
];

function Part({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-xl border border-slate-200 p-4 sm:p-5">
      <legend className="flex items-center gap-2 px-1 font-semibold text-brand-800">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-star-400 text-sm font-bold text-brand-900">
          {n}
        </span>
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

export default async function WizardPage() {
  const actor = await getCurrentActor();
  const mine = await listMyWizardSessions(getDb(), actor);
  return (
    <div className="space-y-14">
      <section aria-labelledby="titulo" className="full-bleed starfield -mt-8 text-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center px-4 pb-14 pt-14 text-center sm:pt-20">
          <p className="pill">
            <Icon name="rocket" className="h-4 w-4" />
            Gratuito para quem tem conta
          </p>
          <h1 id="titulo" className="display mt-5 text-5xl sm:text-7xl">
            Crie seu clube <span className="block text-star-400">de astronomia</span>
          </h1>
          <p className="mt-6 max-w-2xl text-xl font-medium">
            Todo grande clube começou com uma ideia e um punhado de pessoas curiosas.
          </p>
          <p className="mt-3 max-w-2xl text-lg text-brand-100">
            Conte como é a sua escola ou o seu grupo e receba um plano feito para a sua realidade, com atividades,
            materiais, projetos, cronograma e os primeiros passos para tirar o clube do papel.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <a
              href="#questionario"
              className="inline-flex items-center justify-center gap-2 rounded-md bg-star-400 px-6 py-3 font-semibold text-brand-900 hover:bg-star-500"
            >
              Começar meu plano
              <Icon name="arrow" className="h-4 w-4" />
            </a>
            {mine.length > 0 ? (
              <a
                href="#meus"
                className="rounded-md border border-white/60 px-6 py-3 text-center font-semibold hover:bg-white/10"
              >
                Ver meus planos ({mine.length})
              </a>
            ) : null}
          </div>
          <ol className="mt-14 grid w-full gap-4 border-t border-white/15 pt-8 text-left sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-3">
                <span className="display flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-star-400 text-xl text-brand-900">
                  {i + 1}
                </span>
                <div>
                  <h2 className="font-semibold">{s.title}</h2>
                  <p className="mt-1 text-sm text-brand-100">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="o-que-recebe">
        <div className="text-center">
          <p className="pill border-brand-700/30 bg-brand-50 text-brand-700">
            <Icon name="sparkles" className="h-4 w-4" />O que você recebe
          </p>
          <h2 id="o-que-recebe" className="display mt-4 text-4xl text-brand-900 sm:text-5xl">
            Um plano <span className="text-star-500">sob medida</span>
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-slate-700">
            As recomendações seguem regras da equipe do Clube de Astronomia Centauri e mudam conforme as suas respostas.
          </p>
        </div>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {DELIVERABLES.map((d) => (
            <li key={d.title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <span className="icon-tile text-star-500">
                <Icon name={d.icon} />
              </span>
              <h3 className="mt-3 font-semibold text-brand-800">{d.title}</h3>
              <p className="mt-1 text-sm text-slate-700">{d.text}</p>
            </li>
          ))}
        </ul>
      </section>

      {mine.length > 0 ? (
        <section className="mx-auto max-w-3xl space-y-3" aria-labelledby="meus">
          <h2 id="meus" className="text-xl font-semibold">
            Seus planos
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {mine.map((s) => (
              <li
                key={s.id}
                className="lift relative flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-star-400"
              >
                <span className="icon-tile h-9 w-9 shrink-0 text-star-500">
                  <Icon name="rocket" className="h-5 w-5" />
                </span>
                <div>
                  <Link
                    href={`/assistente/${s.id}`}
                    className="font-semibold text-brand-800 after:absolute after:inset-0 after:rounded-xl"
                  >
                    {s.title}
                  </Link>
                  <p className="text-sm text-slate-600">{fmt(s.createdAt)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!actor.userId ? (
        <section id="questionario" className="card mx-auto max-w-3xl space-y-3 text-center">
          <h2 className="text-xl font-semibold">Entre para montar o seu plano</h2>
          <p>Com a conta gratuita, você responde às perguntas e guarda os seus planos para consultar quando quiser.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/entrar?next=/assistente" className="btn-primary">
              Entrar
            </Link>
            <Link href="/cadastrar" className="btn-secondary">
              Criar conta
            </Link>
          </div>
        </section>
      ) : (
        <section
          id="questionario"
          className="mx-auto max-w-3xl scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-md sm:p-8"
          aria-labelledby="questionario-titulo"
        >
          <h2 id="questionario-titulo" className="display text-3xl text-brand-900">
            Conte sobre o seu <span className="text-star-500">clube</span>
          </h2>
          <p className="mb-6 mt-2 text-slate-700">São quatro blocos rápidos. Os campos obrigatórios estão marcados.</p>
          <ActionForm action={createWizardAction} submitLabel="Gerar meu plano" className="space-y-6">
            <Part n={1} title="O seu grupo">
              <Field name="title" label="Nome do clube ou projeto (pode ser provisório)" required maxLength={120} />
              <Select
                name="institutionType"
                label="Tipo de instituição ou grupo"
                options={withEmpty(INSTITUTION_TYPES)}
                required
              />
              <Select name="experience" label="Experiência anterior" options={withEmpty(EXPERIENCE)} required />
            </Part>
            <Part n={2} title="Participantes">
              <div className="grid gap-4 sm:grid-cols-2">
                <Select
                  name="ageRange"
                  label="Faixa etária dos participantes"
                  options={withEmpty(AGE_RANGES)}
                  required
                />
                <Select name="schoolLevel" label="Nível escolar" options={withEmpty(SCHOOL_LEVELS)} required />
              </div>
              <Select
                name="participants"
                label="Quantidade estimada de participantes"
                options={withEmpty(PARTICIPANTS)}
                required
              />
              <Select
                name="teacherAvailability"
                label="Disponibilidade de professores ou adulto responsável"
                options={withEmpty(TEACHER_AVAILABILITY)}
                required
              />
            </Part>
            <Part n={3} title="Recursos e espaço">
              <CheckboxGroup name="resources" legend="Recursos disponíveis" options={opts(RESOURCES)} />
              <CheckboxGroup name="infrastructure" legend="Infraestrutura" options={opts(INFRASTRUCTURE)} />
            </Part>
            <Part n={4} title="Interesses e objetivos">
              <CheckboxGroup name="areas" legend="Áreas de interesse (até 3)" options={opts(AREAS)} required />
              <CheckboxGroup name="goals" legend="Objetivos do projeto (até 3)" options={opts(GOALS)} required />
              <div className="grid gap-4 sm:grid-cols-2">
                <Select
                  name="olympiads"
                  label="Interesse em olimpíadas científicas"
                  options={withEmpty(INTEREST_LEVELS)}
                  required
                />
                <Select
                  name="practical"
                  label="Interesse em atividades práticas"
                  options={withEmpty(INTEREST_LEVELS)}
                  required
                />
              </div>
            </Part>
          </ActionForm>
        </section>
      )}

      <section
        aria-labelledby="depois"
        className="mx-auto flex max-w-3xl flex-col gap-4 rounded-2xl border border-brand-700/20 bg-brand-50 p-6 sm:flex-row sm:items-center"
      >
        <span className="icon-tile shrink-0 text-star-500">
          <Icon name="users" />
        </span>
        <div className="flex-1">
          <h2 id="depois" className="font-semibold text-brand-900">
            Clube criado? Traga ele para a rede
          </h2>
          <p className="mt-1 text-sm text-slate-700">
            Clubes e grupos entram na Comunidade Centauri por solicitação, sem custo. O Clube Centauri envia o
            formulário de cadastro ao responsável e a equipe aprova.
          </p>
        </div>
        <Link href="/cadastrar-organizacao" className="btn-secondary shrink-0 text-center">
          Pedir cadastro do clube
        </Link>
      </section>
    </div>
  );
}
