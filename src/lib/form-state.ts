import { DomainError, ValidationError } from "./errors";
import { ForbiddenError } from "@/modules/permissions";

/** Estado devolvido pelas ações de formulário (useActionState). */
export interface FormState {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string[]>;
}

export const IDLE: FormState = { status: "idle" };

/** Converte erros conhecidos em mensagem segura; erros inesperados viram mensagem genérica. */
export function errorToFormState(error: unknown): FormState {
  if (error instanceof ValidationError) {
    return { status: "error", message: error.message, fieldErrors: error.fieldErrors };
  }
  if (error instanceof ForbiddenError) {
    return { status: "error", message: "Você não tem permissão para esta ação." };
  }
  if (error instanceof DomainError) return { status: "error", message: error.message };
  console.error(error);
  return { status: "error", message: "Algo deu errado. Tente novamente em instantes." };
}
