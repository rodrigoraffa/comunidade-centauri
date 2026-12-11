"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireUser } from "@/modules/accounts/session";
import { cancelMySupporterRequest, requestSupporterLink } from "@/modules/supporters";

export async function requestSupporterLinkAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requireUser("/apoiador");
    const { code } = await requestSupporterLink(getDb(), actor, {
      instagramUsername: String(formData.get("instagramUsername") ?? ""),
    });
    revalidatePath("/apoiador");
    return { status: "success", message: `Pedido registrado. Seu código é ${code}.` };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function cancelSupporterRequestAction(): Promise<FormState> {
  try {
    const actor = await requireUser("/apoiador");
    await cancelMySupporterRequest(getDb(), actor);
    revalidatePath("/apoiador");
    return { status: "success", message: "Pedido cancelado." };
  } catch (e) {
    return errorToFormState(e);
  }
}
