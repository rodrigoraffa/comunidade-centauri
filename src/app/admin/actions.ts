"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/modules/accounts/session";
import { setPlatformRole, setUserBlocked } from "@/modules/admin";
import { createPublicForum } from "@/modules/forums";
import { reviewSchool, setSuperclub } from "@/modules/organizations";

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

export async function setSuperclubAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("organization.superclub.assign");
    const superclub = formData.get("superclub") === "true";
    await setSuperclub(getDb(), actor, { organizationId: String(formData.get("organizationId") ?? ""), superclub });
    revalidatePath("/admin/organizacoes");
    revalidatePath("/organizacoes");
    revalidatePath("/o", "layout");
    return { status: "success", message: superclub ? "Agora é o Superclube." : "Voltou a ser grupo independente." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function reviewSchoolAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("organization.review");
    const approve = formData.get("approve") === "true";
    await reviewSchool(getDb(), actor, {
      organizationId: String(formData.get("organizationId") ?? ""),
      approve,
      note: String(formData.get("note") ?? "") || undefined,
    });
    revalidatePath("/admin/organizacoes");
    return { status: "success", message: approve ? "Escola aprovada." : "Cadastro recusado." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function createPublicForumAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("forum.public.create");
    await createPublicForum(getDb(), actor, {
      name: String(formData.get("name") ?? ""),
      description: String(formData.get("description") ?? "") || undefined,
      categoryId: String(formData.get("categoryId") ?? ""),
      exclusive: formData.get("exclusive") === "on",
    });
    revalidatePath("/admin/foruns");
    revalidatePath("/forum");
    return { status: "success", message: "Fórum criado." };
  } catch (e) {
    return errorToFormState(e);
  }
}
