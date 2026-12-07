"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getCurrentActor } from "@/modules/accounts/session";
import { markAllRead } from "@/modules/notifications";

export async function markAllReadAction(): Promise<FormState> {
  try {
    await markAllRead(getDb(), await getCurrentActor());
    revalidatePath("/", "layout");
    return { status: "success", message: "Tudo marcado como lido." };
  } catch (e) {
    return errorToFormState(e);
  }
}
