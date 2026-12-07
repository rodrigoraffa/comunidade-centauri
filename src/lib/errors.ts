/** Erro de regra de negócio com mensagem segura para mostrar ao usuário. */
export class DomainError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}

export class ValidationError extends DomainError {
  readonly fieldErrors: Record<string, string[]>;
  constructor(fieldErrors: Record<string, string[]>) {
    super("validation", "Verifique os campos destacados.");
    this.name = "ValidationError";
    this.fieldErrors = fieldErrors;
  }
}

/** Erro levantado por gatilhos do banco (errcode P0001), com a mensagem em português. */
export function databaseRuleMessage(error: unknown): string | null {
  let e: unknown = error;
  for (let i = 0; i < 3 && e && typeof e === "object"; i++) {
    const maybe = e as { code?: string; message?: string; cause?: unknown };
    if (maybe.code === "P0001" && maybe.message) return maybe.message;
    e = maybe.cause;
  }
  return null;
}
