"use server";

import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getCurrentActor, getSessionEmail } from "@/modules/accounts/session";
import { issueGuardianLink } from "@/modules/minors";

export interface GuardianLinkState extends FormState {
  url?: string;
  expiresAt?: string;
  guardianEmail?: string;
}

/** D-045: o menor gera o link para mandar ao responsável (aparece uma vez). */
export async function issueGuardianLinkAction(
  _prev: GuardianLinkState,
  formData: FormData,
): Promise<GuardianLinkState> {
  try {
    const actor = await getCurrentActor();
    const { token, expiresAt, guardianEmail } = await issueGuardianLink(getDb(), actor, {
      guardianEmail: String(formData.get("guardianEmail") ?? "") || undefined,
      ownEmail: await getSessionEmail(),
    });
    return {
      status: "success",
      guardianEmail,
      url: siteUrl(`/responsavel/${token}`),
      expiresAt: expiresAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }),
    };
  } catch (e) {
    return errorToFormState(e);
  }
}
