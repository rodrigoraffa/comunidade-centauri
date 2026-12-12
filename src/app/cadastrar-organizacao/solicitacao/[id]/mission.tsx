"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { FormMessage, FormStateScope, useActionFormState } from "@/components/form";
import type { FormState } from "@/lib/form-state";

/**
 * Formulário em etapas ("missão de cadastro", D-044): barra de progresso, selo
 * por etapa concluída e revisão final. Todas as etapas ficam no mesmo
 * formulário (só a visível aparece), então o envio é um só.
 */

type Step = { title: string; badge: string };

const MissionContext = createContext<{
  step: number;
  setStep: (n: number) => void;
  done: Set<number>;
  markDone: (n: number) => void;
  formRef: RefObject<HTMLFormElement | null>;
  fieldSteps: Record<string, number>;
} | null>(null);

function useMission() {
  const ctx = useContext(MissionContext);
  if (!ctx) throw new Error("Use dentro de <Mission>.");
  return ctx;
}

export function Mission({
  steps,
  fieldSteps,
  children,
}: {
  steps: Step[];
  fieldSteps: Record<string, number>;
  children: ReactNode;
}) {
  const [step, setStepState] = useState(0);
  const [done, setDone] = useState<Set<number>>(new Set());
  const formRef = useRef<HTMLFormElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const setStep = (n: number) => {
    setStepState(n);
    // Leva o foco ao título da etapa (teclado e leitor de tela).
    requestAnimationFrame(() => headingRef.current?.focus());
  };
  const markDone = (n: number) => setDone((d) => new Set(d).add(n));
  const [warning, setWarning] = useState<string | null>(null);
  const percent = Math.round((done.size / steps.length) * 100);
  const last = steps.length - 1;

  function next() {
    const panel = document.querySelector<HTMLElement>(`[data-mission-panel="${step}"]`);
    const missing = panel
      ? [...panel.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("[required]")].filter(
          (el) => el.type !== "checkbox" && !el.value.trim(),
        )
      : [];
    const groups = panel ? [...panel.querySelectorAll<HTMLElement>("[data-required-group]")] : [];
    const emptyGroup = groups.find((g) => !g.querySelector("input:checked"));
    if (missing.length > 0 || emptyGroup) {
      setWarning("Preencha os campos obrigatórios desta etapa para seguir.");
      (missing[0] ?? emptyGroup?.querySelector("input"))?.focus();
      return;
    }
    setWarning(null);
    markDone(step);
    setStep(Math.min(step + 1, last));
  }

  return (
    <MissionContext value={{ step, setStep, done, markDone, formRef, fieldSteps }}>
      <div className="space-y-6">
        <div className="card space-y-3" aria-label="Progresso da missão">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold">Missão de cadastro</span>
            <span aria-live="polite">{percent}% concluído</span>
          </div>
          <div
            className="relative h-3 rounded-full bg-slate-200"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label="Progresso"
          >
            <div className="h-3 rounded-full bg-brand-700 transition-all" style={{ width: `${percent}%` }} />
            <span
              aria-hidden="true"
              className="absolute -top-2 text-lg transition-all"
              style={{ left: `calc(${percent}% - 0.75rem)` }}
            >
              🚀
            </span>
          </div>
          <ol className="flex flex-wrap gap-2">
            {steps.map((s, i) => {
              const isDone = done.has(i);
              const reachable = i <= step || isDone || done.has(i - 1);
              return (
                <li key={s.title}>
                  <button
                    type="button"
                    disabled={!reachable}
                    onClick={() => setStep(i)}
                    aria-current={i === step ? "step" : undefined}
                    className={`flex items-center gap-1 rounded-full border px-3 py-1 text-sm ${
                      i === step
                        ? "border-brand-700 bg-brand-50 font-semibold text-brand-800"
                        : isDone
                          ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                          : "border-slate-300 text-slate-700 disabled:opacity-60"
                    }`}
                  >
                    <span aria-hidden="true">{isDone ? "✅" : s.badge}</span>
                    {i + 1}. {s.title}
                    {isDone ? <span className="sr-only"> (concluída)</span> : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">
          Etapa {step + 1} de {steps.length}: {steps[step]!.title}
        </h2>

        {children}

        {warning ? (
          <p role="alert" className="text-sm text-red-700">
            {warning}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-between gap-2">
          <button
            type="button"
            className="btn-secondary"
            disabled={step === 0}
            onClick={() => {
              setWarning(null);
              setStep(Math.max(step - 1, 0));
            }}
          >
            Voltar
          </button>
          {step < last ? (
            <button type="button" className="btn-primary" onClick={next}>
              Próxima etapa
            </button>
          ) : null}
        </div>
      </div>
    </MissionContext>
  );
}

export function MissionPanel({ step, children }: { step: number; children: ReactNode }) {
  const { step: current } = useMission();
  return (
    <div data-mission-panel={step} hidden={step !== current} className="space-y-4">
      {children}
    </div>
  );
}

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** O formulário principal: ao voltar com erro, abre a primeira etapa com problema. */
export function MissionForm({ action, children }: { action: Action; children: ReactNode }) {
  const { formRef, fieldSteps, setStep } = useMission();
  const [state, formAction] = useActionFormState(action);
  useEffect(() => {
    if (state.status !== "error" || !state.fieldErrors) return;
    const steps = Object.keys(state.fieldErrors)
      .map((k) => fieldSteps[k.split(".")[0]!])
      .filter((n): n is number => n !== undefined);
    if (steps.length > 0) setStep(Math.min(...steps));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando chega um novo resultado
  }, [state]);
  return (
    <FormStateScope state={state}>
      <form ref={formRef} action={formAction} noValidate className="space-y-4">
        <FormMessage />
        {children}
      </form>
    </FormStateScope>
  );
}

/** Revisão final: mostra como a organização vai aparecer, com o que foi digitado. */
export function MissionReview({ logoUrl, kindLabels }: { logoUrl: string | null; kindLabels: Record<string, string> }) {
  const { step, formRef } = useMission();
  const [data, setData] = useState<Record<string, string>>({});
  const [areas, setAreas] = useState<string[]>([]);
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const fd = new FormData(form);
    const values: Record<string, string> = {};
    for (const [k, v] of fd.entries()) if (typeof v === "string") values[k] = v;
    setData(values);
    setAreas(fd.getAll("scienceAreas").map(String));
  }, [step, formRef]);
  const place = [data.city, data.state].filter(Boolean).join("/");
  return (
    <div className="space-y-4">
      <div className="card flex items-center gap-4">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- logo privado servido pela rota da solicitação
          <img src={logoUrl} alt="Logo enviado" className="h-20 w-20 shrink-0 rounded-lg border object-contain" />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border text-3xl"
          >
            🪐
          </span>
        )}
        <div>
          <p className="text-lg font-bold">{data.orgName || "Nome da organização"}</p>
          <p className="text-sm text-slate-700">
            {kindLabels[data.kind ?? ""] ?? "Categoria"}
            {place ? ` · ${place}` : ""}
          </p>
          {data.foundedOn ? (
            <p className="text-sm text-slate-600">
              Desde {new Date(`${data.foundedOn}T12:00:00Z`).toLocaleDateString("pt-BR")}
            </p>
          ) : null}
        </div>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-medium">Áreas</dt>
          <dd>{areas.length ? areas.join(", ") : "—"}</dd>
        </div>
        <div>
          <dt className="font-medium">Site e redes</dt>
          <dd>{[data.website, data.socialLinks].filter(Boolean).join(" · ") || "—"}</dd>
        </div>
        <div>
          <dt className="font-medium">Responsável</dt>
          <dd>{data.leaderFullName || "—"}</dd>
        </div>
        <div>
          <dt className="font-medium">Integrantes (aprox.)</dt>
          <dd>{data.approxMembers || "—"}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="font-medium">Descrição</dt>
          <dd className="whitespace-pre-line">{data.description || "—"}</dd>
        </div>
      </dl>
      <p className="text-sm text-slate-600">
        Depois da aprovação, a página pública da organização mostra o logo, o nome, a categoria, a cidade, a data de
        fundação, o site, as redes e a descrição. Telefone e e-mail do responsável ficam só com a administração.
      </p>
    </div>
  );
}
