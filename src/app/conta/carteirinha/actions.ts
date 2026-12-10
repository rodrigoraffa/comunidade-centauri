"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { setCardOrganization } from "@/modules/accounts";
import { getCurrentActor } from "@/modules/accounts/session";

export async function setCardOrganizationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await getCurrentActor();
    await setCardOrganization(getDb(), actor, { organizationId: String(formData.get("organizationId") ?? "") });
    revalidatePath("/conta/carteirinha");
    return { status: "success", message: "Carteirinha atualizada." };
  } catch (e) {
    return errorToFormState(e);
  }
}
