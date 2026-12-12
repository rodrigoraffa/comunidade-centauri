"use client";

import { createContext, useActionState, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/form-state";

/** Estado do formulário no cliente: o da ação + valores digitados (para não perdê-los após erro). */
type ClientFormState = FormState & { values?: Record<string, string>; attempt?: number };

const FormStateContext = createContext<ClientFormState>({ status: "idle" });

const SECRET_FIELDS = /password|confirm|code|token/i;

/** Valores não secretos enviados, para repor nos campos quando a ação falha. */
function keepValues(fd: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [k, v] of fd.entries()) {
    if (typeof v !== "string" || SECRET_FIELDS.test(k)) continue;
    // Grupos de caixas de seleção mandam o mesmo nome várias vezes.
    values[k] = k in values ? `${values[k]}\n${v}` : v;
  }
  return values;
}

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/**
 * Formulário ligado a uma ação de servidor, com mensagens acessíveis
 * (role="alert"/"status") e erros por campo.
 */
export function ActionForm({
  action,
  submitLabel,
  children,
  className,
  successContent,
}: {
  action: Action;
  submitLabel: string;
  children?: ReactNode;
  className?: string;
  /** Substitui o formulário quando a ação dá certo (ex.: "verifique seu e-mail"). */
  successContent?: ReactNode;
}) {
  const [state, formAction] = useActionState(
    async (prev: ClientFormState, fd: FormData): Promise<ClientFormState> => {
      const result = await action(prev, fd);
      return {
        ...result,
        values: result.status === "error" ? keepValues(fd) : undefined,
        attempt: (prev.attempt ?? 0) + 1,
      };
    },
    { status: "idle" } as ClientFormState,
  );
  if (state.status === "success" && successContent !== undefined) {
    return (
      <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-emerald-950">
        <p className="font-medium">{state.message}</p>
        {successContent}
      </div>
    );
  }
  return (
    <FormStateContext value={state}>
      <form action={formAction} className={className ?? "space-y-4"} noValidate>
        <FormMessage />
        {children}
        <SubmitButton label={submitLabel} />
      </form>
    </FormStateContext>
  );
}

/**
 * O mesmo estado do ActionForm, para formulários com layout próprio (ex.: etapas).
 * Use com {@link FormStateScope} para os campos lerem erros e valores.
 */
export function useActionFormState(action: Action) {
  return useActionState(
    async (prev: ClientFormState, fd: FormData): Promise<ClientFormState> => {
      const result = await action(prev, fd);
      return {
        ...result,
        values: result.status === "error" ? keepValues(fd) : undefined,
        attempt: (prev.attempt ?? 0) + 1,
      };
    },
    { status: "idle" } as ClientFormState,
  );
}

export function FormStateScope({ state, children }: { state: ClientFormState; children: ReactNode }) {
  return <FormStateContext value={state}>{children}</FormStateContext>;
}

export function FormMessage() {
  const state = useContext(FormStateContext);
  if (!state.message) return null;
  const isError = state.status === "error";
  return (
    <p
      role={isError ? "alert" : "status"}
      className={
        isError
          ? "rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
          : "rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
      }
    >
      {state.message}
    </p>
  );
}

export function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-disabled={pending} className="btn-primary w-full sm:w-auto">
      {pending ? "Enviando…" : label}
    </button>
  );
}

export function Field({
  name,
  label,
  type = "text",
  autoComplete,
  required,
  hint,
  defaultValue,
  inputMode,
  maxLength,
}: {
  name: string;
  label: string;
  type?: string;
  autoComplete?: string;
  required?: boolean;
  hint?: string;
  defaultValue?: string;
  inputMode?: "numeric" | "text" | "email";
  maxLength?: number;
}) {
  const id = useId();
  const state = useContext(FormStateContext);
  const errors = state.fieldErrors?.[name];
  const value = state.values?.[name] ?? defaultValue;
  const key = `${name}-${state.attempt ?? 0}`;
  const describedBy =
    [hint ? `${id}-hint` : null, errors ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {type === "textarea" ? (
        <textarea
          key={key}
          id={id}
          name={name}
          required={required}
          defaultValue={value}
          maxLength={maxLength}
          aria-invalid={errors ? true : undefined}
          aria-describedby={describedBy}
          rows={4}
          className="input"
        />
      ) : (
        <input
          key={key}
          id={id}
          name={name}
          type={type}
          autoComplete={autoComplete}
          required={required}
          defaultValue={value}
          inputMode={inputMode}
          maxLength={maxLength}
          aria-invalid={errors ? true : undefined}
          aria-describedby={describedBy}
          className="input"
        />
      )}
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-slate-600">
          {hint}
        </p>
      ) : null}
      {errors ? (
        <p id={`${id}-error`} className="text-sm text-red-700">
          {errors.join(" ")}
        </p>
      ) : null}
    </div>
  );
}

export function Checkbox({
  name,
  children,
  required,
  defaultChecked,
}: {
  name: string;
  children: ReactNode;
  required?: boolean;
  defaultChecked?: boolean;
}) {
  const id = useId();
  const state = useContext(FormStateContext);
  const errors = state.fieldErrors?.[name];
  return (
    <div className="space-y-1">
      <div className="flex items-start gap-2">
        <input
          key={`${name}-${state.attempt ?? 0}`}
          defaultChecked={state.values ? state.values[name] === "on" : defaultChecked}
          id={id}
          name={name}
          type="checkbox"
          required={required}
          aria-invalid={errors ? true : undefined}
          aria-describedby={errors ? `${id}-error` : undefined}
          className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-brand-700)]"
        />
        <label htmlFor={id} className="text-sm">
          {children}
        </label>
      </div>
      {errors ? (
        <p id={`${id}-error`} className="text-sm text-red-700">
          {errors.join(" ")}
        </p>
      ) : null}
    </div>
  );
}

export function Select({
  name,
  label,
  options,
  defaultValue,
  hint,
  required,
}: {
  name: string;
  label: string;
  options: readonly { value: string; label: string }[];
  defaultValue?: string;
  hint?: string;
  required?: boolean;
}) {
  const id = useId();
  const state = useContext(FormStateContext);
  const errors = state.fieldErrors?.[name];
  const describedBy =
    [hint ? `${id}-hint` : null, errors ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <select
        key={`${name}-${state.attempt ?? 0}`}
        id={id}
        name={name}
        required={required}
        defaultValue={state.values?.[name] ?? defaultValue}
        aria-invalid={errors ? true : undefined}
        aria-describedby={describedBy}
        className="input"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-slate-600">
          {hint}
        </p>
      ) : null}
      {errors ? (
        <p id={`${id}-error`} className="text-sm text-red-700">
          {errors.join(" ")}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Campo de imagem com prévia. O tamanho é conferido já no navegador para a
 * pessoa não esperar um envio que será recusado; o servidor confere de novo.
 */
export function ImageField(props: { name: string; label: string; accept: string; maxBytes: number; hint?: string }) {
  const state = useContext(FormStateContext);
  // O formulário volta vazio depois de cada envio; a prévia recomeça junto.
  return (
    <ImageFieldInput
      key={`${props.name}-${state.attempt ?? 0}`}
      {...props}
      serverErrors={state.fieldErrors?.[props.name]}
    />
  );
}

function ImageFieldInput({
  name,
  label,
  accept,
  maxBytes,
  hint,
  serverErrors,
}: {
  name: string;
  label: string;
  accept: string;
  maxBytes: number;
  hint?: string;
  serverErrors?: string[];
}) {
  const id = useId();
  const [preview, setPreview] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);
  const errors = localError ? [localError] : serverErrors;
  const describedBy =
    [hint ? `${id}-hint` : null, errors ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="flex items-center gap-3">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:), não passa pelo otimizador
          <img src={preview} alt="Prévia do logo" className="h-16 w-16 shrink-0 rounded-md border object-contain" />
        ) : null}
        <input
          id={id}
          name={name}
          type="file"
          accept={accept}
          aria-invalid={errors ? true : undefined}
          aria-describedby={describedBy}
          className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-brand-700 file:px-3 file:py-2 file:font-semibold file:text-white"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            setLocalError(null);
            setPreview(null);
            if (!file) return;
            if (file.size > maxBytes) {
              e.currentTarget.value = "";
              setLocalError(`A imagem passa de ${Math.round(maxBytes / 1024 / 1024)} MB. Use uma imagem menor.`);
              return;
            }
            setPreview(URL.createObjectURL(file));
          }}
        />
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-slate-600">
          {hint}
        </p>
      ) : null}
      {errors ? (
        <p id={`${id}-error`} className="text-sm text-red-700">
          {errors.join(" ")}
        </p>
      ) : null}
    </div>
  );
}

/** Campos ocultos (ids etc.) dentro de um ActionForm. */
export function Hidden({ values }: { values: Record<string, string> }) {
  return (
    <>
      {Object.entries(values).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
    </>
  );
}

/** Grupo de caixas de seleção (várias respostas) com legenda e erro do grupo. */
export function CheckboxGroup({
  name,
  legend,
  options,
  hint,
  required,
  defaultValues = [],
}: {
  name: string;
  legend: string;
  options: readonly { value: string; label: string }[];
  hint?: string;
  required?: boolean;
  defaultValues?: readonly string[];
}) {
  const id = useId();
  const state = useContext(FormStateContext);
  const errors = Object.entries(state.fieldErrors ?? {})
    .filter(([k]) => k === name || k.startsWith(`${name}.`))
    .flatMap(([, v]) => v)
    .filter(Boolean);
  const chosen = state.values ? (state.values[name]?.split("\n") ?? []) : defaultValues;
  const describedBy =
    [hint ? `${id}-hint` : null, errors.length ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset className="space-y-2" aria-describedby={describedBy} aria-invalid={errors.length ? true : undefined}>
      <legend className="text-sm font-medium">
        {legend}
        {required ? <span aria-hidden="true"> *</span> : null}
      </legend>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-slate-600">
          {hint}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label key={o.value} className="flex items-start gap-2 text-sm">
            <input
              key={`${name}-${o.value}-${state.attempt ?? 0}`}
              type="checkbox"
              name={name}
              value={o.value}
              defaultChecked={chosen.includes(o.value)}
              className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-brand-700)]"
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      {errors.length ? (
        <p id={`${id}-error`} className="text-sm text-red-700">
          {[...new Set(errors)].join(" ")}
        </p>
      ) : null}
    </fieldset>
  );
}
