import type { Metadata } from "next";
import Link from "next/link";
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
  title: "Assistente de criação de clubes",
  description: "Responda algumas perguntas e receba um plano para criar o clube científico da sua escola ou grupo.",
};

const opts = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));
const withEmpty = (o: Record<string, string>) => [{ value: "", label: "Escolha uma opção" }, ...opts(o)];
const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "medium" });

export default async function WizardPage() {
  const actor = await getCurrentActor();
  const mine = await listMyWizardSessions(getDb(), actor);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Assistente de criação de clubes</h1>
        <p className="text-slate-700">
          Responda às perguntas sobre a sua escola ou grupo. O assistente monta um diagnóstico, sugere atividades,
          materiais da Biblioteca e projetos, e propõe um cronograma e um plano de implantação por etapas, que você pode
          baixar em PDF. As recomendações seguem regras da equipe Centauri e mudam conforme as suas respostas.
        </p>
      </header>

      {mine.length > 0 ? (
        <section className="card space-y-2" aria-labelledby="meus">
          <h2 id="meus" className="font-semibold">
            Seus relatórios
          </h2>
          <ul className="space-y-1">
            {mine.map((s) => (
              <li key={s.id}>
                <Link href={`/assistente/${s.id}`} className="link">
                  {s.title}
                </Link>{" "}
                <span className="text-sm text-slate-600">· {fmt(s.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!actor.userId ? (
        <section className="card space-y-2">
          <p>Para usar o assistente e guardar seus relatórios, entre na sua conta. O cadastro é gratuito.</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/entrar?next=/assistente" className="btn-primary">
              Entrar
            </Link>
            <Link href="/cadastrar" className="btn-secondary">
              Criar conta
            </Link>
          </div>
        </section>
      ) : (
        <section className="card" aria-labelledby="questionario">
          <h2 id="questionario" className="mb-4 text-lg font-semibold">
            Questionário
          </h2>
          <ActionForm action={createWizardAction} submitLabel="Gerar meu plano" className="space-y-5">
            <Field name="title" label="Nome do clube ou projeto (pode ser provisório)" required maxLength={120} />
            <Select
              name="institutionType"
              label="Tipo de instituição ou grupo"
              options={withEmpty(INSTITUTION_TYPES)}
              required
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select name="ageRange" label="Faixa etária dos participantes" options={withEmpty(AGE_RANGES)} required />
              <Select name="schoolLevel" label="Nível escolar" options={withEmpty(SCHOOL_LEVELS)} required />
            </div>
            <CheckboxGroup name="areas" legend="Áreas de interesse (até 3)" options={opts(AREAS)} required />
            <Select
              name="participants"
              label="Quantidade estimada de participantes"
              options={withEmpty(PARTICIPANTS)}
              required
            />
            <CheckboxGroup name="resources" legend="Recursos disponíveis" options={opts(RESOURCES)} />
            <CheckboxGroup name="infrastructure" legend="Infraestrutura" options={opts(INFRASTRUCTURE)} />
            <Select
              name="teacherAvailability"
              label="Disponibilidade de professores ou adulto responsável"
              options={withEmpty(TEACHER_AVAILABILITY)}
              required
            />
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
            <Select name="experience" label="Experiência anterior" options={withEmpty(EXPERIENCE)} required />
          </ActionForm>
        </section>
      )}
    </div>
  );
}
