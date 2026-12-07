"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getCurrentActor } from "@/modules/accounts/session";
import { proposeBlock, resolveReports, suspendUser, warnUser } from "@/modules/moderation";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function resolveReportsAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const decision = str(fd, "decision") as "keep" | "hide";
    await resolveReports(getDb(), await getCurrentActor(), {
      targetType: str(fd, "targetType") as "post",
      targetId: str(fd, "targetId"),
      decision,
      note: str(fd, "note"),
    });
    revalidatePath("/moderacao");
    return { status: "success", message: decision === "hide" ? "Conteúdo ocultado." : "Conteúdo mantido." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function sanctionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const kind = str(fd, "kind");
    const input = { userId: str(fd, "userId"), reason: str(fd, "reason") };
    const db = getDb();
    const actor = await getCurrentActor();
    if (kind === "warning") await warnUser(db, actor, input);
    else if (kind === "suspension") await suspendUser(db, actor, input);
    else if (kind === "block_proposal") await proposeBlock(db, actor, input);
    else return { status: "error", message: "Medida inválida." };
    revalidatePath("/moderacao");
    return {
      status: "success",
      message:
        kind === "warning"
          ? "Advertência registrada."
          : kind === "suspension"
            ? "Suspensão aplicada."
            : "Proposta de bloqueio enviada à administração.",
    };
  } catch (e) {
    return errorToFormState(e);
  }
}
