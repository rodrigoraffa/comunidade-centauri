"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getCurrentActor, getSessionEmail } from "@/modules/accounts/session";
import { decideGuardianConsent, type GuardianDecisionInput } from "@/modules/minors";

/** D-045: o responsável aprova ou recusa a conta do menor; o resultado aparece no painel. */
export async function guardianDecisionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let result: "approved" | "declined";
  try {
    const actor = await getCurrentActor();
    const input = Object.fromEntries(formData.entries()) as unknown as GuardianDecisionInput;
    result = await decideGuardianConsent(getDb(), actor, await getSessionEmail(), input);
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/conta/responsavel?decisao=${result === "approved" ? "aprovada" : "recusada"}`);
}
