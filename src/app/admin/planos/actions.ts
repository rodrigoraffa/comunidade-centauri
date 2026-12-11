"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/modules/accounts/session";
import {
  createPlan,
  deleteDraftPlan,
  retirePlan,
  reviewPlan,
  submitPlan,
  updatePlan,
  type PlanInput,
} from "@/modules/affiliations";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

function readPlan(fd: FormData): PlanInput {
  return {
    modality: str(fd, "modality") as "individual",
    name: str(fd, "name"),
    description: str(fd, "description"),
    benefits: str(fd, "benefits"),
    price: str(fd, "price"),
    durationMonths: str(fd, "durationMonths") as unknown as number,
    grantsExclusiveMaterials: fd.get("grantsExclusiveMaterials") === "on",
    grantsPrivateForums: fd.get("grantsPrivateForums") === "on",
    channel: str(fd, "channel") === "instagram" ? "instagram" : "internal",
    grantsSupporterArea: fd.get("grantsSupporterArea") === "on",
  };
}

function done(message: string): FormState {
  revalidatePath("/admin/planos");
  revalidatePath("/filiacao");
  return { status: "success", message };
}

export async function createPlanAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await createPlan(getDb(), await requireAdmin("plans.manage"), readPlan(fd));
    return done("Plano criado como rascunho.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function updatePlanAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await updatePlan(getDb(), await requireAdmin("plans.manage"), str(fd, "id"), readPlan(fd));
    return done("Rascunho salvo.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function submitPlanAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await submitPlan(getDb(), await requireAdmin("plans.manage"), str(fd, "id"));
    return done("Enviado para aprovação do superadministrador.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function reviewPlanAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const approve = str(fd, "approve") === "true";
    await reviewPlan(getDb(), await requireAdmin("plans.approve"), str(fd, "id"), approve);
    return done(approve ? "Plano aprovado e à venda." : "Plano devolvido para rascunho.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function retirePlanAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await retirePlan(getDb(), await requireAdmin("plans.approve"), str(fd, "id"));
    return done("Venda encerrada. Filiações em vigor continuam até vencer.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function deletePlanAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await deleteDraftPlan(getDb(), await requireAdmin("plans.manage"), str(fd, "id"));
    return done("Rascunho apagado.");
  } catch (e) {
    return errorToFormState(e);
  }
}
