"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/modules/accounts/session";
import { setPlatformRole, setUserBlocked } from "@/modules/admin";

export async function setUserBlockedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("user.block");
    const blocked = formData.get("blocked") === "true";
    await setUserBlocked(getDb(), actor, {
      userId: String(formData.get("userId") ?? ""),
      blocked,
      reason: String(formData.get("reason") ?? "") || undefined,
    });
    revalidatePath("/admin/usuarios");
    return { status: "success", message: blocked ? "Conta bloqueada." : "Conta desbloqueada." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function setPlatformRoleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("platform_roles.manage");
    const grant = formData.get("grant") === "true";
    await setPlatformRole(getDb(), actor, {
      userId: String(formData.get("userId") ?? ""),
      role: String(formData.get("role") ?? "") as "moderator",
      grant,
    });
    revalidatePath("/admin/usuarios");
    return { status: "success", message: grant ? "Papel concedido." : "Papel removido." };
  } catch (e) {
    return errorToFormState(e);
  }
}
