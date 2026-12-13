import type { Metadata } from "next";
import { ActionForm, Checkbox, Field, Hidden, Select } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import {
  ACHIEVEMENT_ICONS,
  CRITERION_LABELS,
  listAchievementsForAdmin,
  listXpRules,
  pendingActivities,
} from "@/modules/planetary-defense";
import { decideActivityAction, saveAchievementAction, saveXpRuleAction } from "../actions";
import { PdNav } from "../_nav";

export const metadata: Metadata = { title: "XP e conquistas · Defesa Planetária" };

const CRITERIA = Object.entries(CRITERION_LABELS).map(([value, label]) => ({ value, label }));
const ICONS = ACHIEVEMENT_ICONS.map((i) => ({ value: i, label: i }));

export default async function GamificationAdmin() {
  const actor = await requireAdmin("planetary.manage");
  const db = getDb();
  const [rules, achievements, pending] = await Promise.all([
    listXpRules(db),
    listAchievementsForAdmin(db, actor),
    pendingActivities(db, actor),
  ]);
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">XP, conquistas e atividades</h1>
        <p className="text-slate-700">
          A pontuação é de engajamento, não reconhecimento científico oficial. Participantes nunca lançam, validam nem
          alteram a própria pontuação. Detecções só pontuam depois da validação da coordenação, na tela da campanha.
          Para o ranking, use a chave em “Visão geral e textos”.
        </p>
        <PdNav />
      </div>

      <section className="card space-y-3" aria-labelledby="fila">
        <h2 id="fila" className="text-lg font-semibold">
          Atividades aguardando validação ({pending.length})
        </h2>
        {pending.length === 0 ? <p className="text-sm text-slate-600">Nada pendente.</p> : null}
        <ul className="space-y-2">
          {pending.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
              <span>
                <strong>{a.displayName}</strong>: {a.description}
                <span className="block text-xs text-slate-600">
                  {a.ruleLabel} ({a.points} XP){a.campaignTitle ? ` · ${a.campaignTitle}` : ""}
                </span>
              </span>
              <span className="flex gap-2">
                <InlineAction
                  action={decideActivityAction}
                  fields={{ id: a.id, approve: "1" }}
                  label="Validar"
                  variant="primary"
                />
                <InlineAction
                  action={decideActivityAction}
                  fields={{ id: a.id, approve: "0" }}
                  label="Não validar"
                  variant="danger"
                />
              </span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-slate-600">
          Para registrar uma atividade, ajustar XP ou conceder uma conquista especial, abra o participante na tela da
          campanha.
        </p>
      </section>

      <section className="card space-y-3" aria-labelledby="regras">
        <h2 id="regras" className="text-lg font-semibold">
          Regras de pontuação
        </h2>
        <ul className="space-y-3">
          {rules.map((r) => (
            <li key={r.key} className="border-b pb-3">
              <ActionForm
                action={saveXpRuleAction}
                submitLabel="Salvar"
                className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_auto]"
              >
                <Hidden values={{ key: r.key }} />
                <Field name="label" label={`Regra (${r.key})`} defaultValue={r.label} />
                <Field name="points" label="XP" defaultValue={String(r.points)} inputMode="numeric" />
                <div className="space-y-1 sm:col-span-3">
                  <Checkbox name="requiresValidation" defaultChecked={r.requiresValidation}>
                    Só pontua depois da validação da coordenação
                  </Checkbox>
                  <Checkbox name="active" defaultChecked={r.active}>
                    Ativa
                  </Checkbox>
                </div>
              </ActionForm>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3" aria-labelledby="conquistas">
        <h2 id="conquistas" className="text-lg font-semibold">
          Conquistas ({achievements.length})
        </h2>
        <ul className="space-y-3">
          {achievements.map(({ achievement: a, holders }) => (
            <li key={a.id} className="card space-y-2">
              <p className="font-semibold">
                {a.name}{" "}
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-normal">
                  {CRITERION_LABELS[a.criterion]}
                  {a.criterion !== "manual" ? ` ≥ ${a.threshold}` : ""} · {holders} pessoa(s) ·{" "}
                  {a.active ? "ativa" : "inativa"}
                </span>
              </p>
              <p className="text-sm text-slate-700">{a.description}</p>
              <details>
                <summary className="cursor-pointer text-sm underline underline-offset-2">Editar</summary>
                <div className="mt-3">
                  <AchievementForm values={a} />
                </div>
              </details>
            </li>
          ))}
        </ul>
        <details className="card">
          <summary className="cursor-pointer font-semibold">Criar conquista</summary>
          <div className="mt-3">
            <AchievementForm />
          </div>
        </details>
      </section>
    </div>
  );
}

function AchievementForm({
  values,
}: {
  values?: {
    id: string;
    key: string;
    name: string;
    description: string;
    icon: string;
    criterion: string;
    threshold: number;
    position: number;
    active: boolean;
  };
}) {
  return (
    <ActionForm action={saveAchievementAction} submitLabel={values ? "Salvar conquista" : "Criar conquista"}>
      <Hidden values={{ id: values?.id ?? "" }} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="name" label="Nome" defaultValue={values?.name} maxLength={80} />
        <Field
          name="key"
          label="Código"
          defaultValue={values?.key}
          hint="Letras minúsculas, números e _ (ex.: maratonista)."
        />
      </div>
      <Field name="description" label="Descrição" defaultValue={values?.description} maxLength={300} />
      <div className="grid gap-4 sm:grid-cols-4">
        <Select
          name="criterion"
          label="Critério"
          options={CRITERIA}
          defaultValue={values?.criterion ?? "campaigns_validated"}
        />
        <Field name="threshold" label="Mínimo" defaultValue={String(values?.threshold ?? 1)} inputMode="numeric" />
        <Select name="icon" label="Ícone" options={ICONS} defaultValue={values?.icon ?? "medal"} />
        <Field name="position" label="Ordem" defaultValue={String(values?.position ?? 0)} inputMode="numeric" />
      </div>
      <Checkbox name="active" defaultChecked={values?.active ?? true}>
        Ativa
      </Checkbox>
    </ActionForm>
  );
}
