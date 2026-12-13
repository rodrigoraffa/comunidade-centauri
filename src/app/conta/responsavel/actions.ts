"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getCurrentActor } from "@/modules/accounts/session";
import { revokeGuardianConsent } from "@/modules/minors";

/** D-045: o responsável retira a aprovação (a conta do menor para na hora). */
export async function revokeGuardianConsentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await getCurrentActor();
    await revokeGuardianConsent(getDb(), actor, String(formData.get("minorUserId") ?? ""));
  } catch (e) {
    return errorToFormState(e);
  }
  redirect("/conta/responsavel?decisao=retirada");
}
