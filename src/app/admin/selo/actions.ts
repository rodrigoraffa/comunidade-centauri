"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/modules/accounts/session";
import {
  createSealVersion,
  deleteDraftVersion,
  removeCriterion,
  reviewSealVersion,
  saveCriterion,
  setEvaluator,
  submitSealVersion,
  updateSealVersion,
  type VersionInput,
} from "@/modules/seal";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

function done(message: string): FormState {
  revalidatePath("/admin/selo");
  revalidatePath("/admin/selo/criterios");
  revalidatePath("/selo");
  return { status: "success", message };
}

function readVersion(fd: FormData): VersionInput {
  return {
    title: str(fd, "title"),
    levels: str(fd, "levels"),
    validityMonths: str(fd, "validityMonths") as unknown as number,
    divergenceThreshold: str(fd, "divergenceThreshold") as unknown as number,
    appealDays: str(fd, "appealDays") as unknown as number,
    retryMonths: str(fd, "retryMonths") as unknown as number,
  };
}

export async function evaluatorAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const add = str(fd, "designate") === "true";
    await setEvaluator(getDb(), await requireAdmin("seal.evaluators.manage"), str(fd, "userId"), add);
    return done(add ? "Avaliador designado." : "Designação removida.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function createVersionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await createSealVersion(getDb(), await requireAdmin("seal.criteria.manage"), readVersion(fd));
    return done("Versão criada como rascunho.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function updateVersionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await updateSealVersion(getDb(), await requireAdmin("seal.criteria.manage"), str(fd, "id"), readVersion(fd));
    return done("Rascunho salvo.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function saveCriterionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await saveCriterion(getDb(), await requireAdmin("seal.criteria.manage"), {
      id: str(fd, "id") || undefined,
      versionId: str(fd, "versionId"),
      position: str(fd, "position") as unknown as number,
      title: str(fd, "title"),
      description: str(fd, "description"),
      evidenceHint: str(fd, "evidenceHint"),
      points: str(fd, "points") as unknown as number,
      mandatory: fd.get("mandatory") === "on",
    });
    return done("Critério salvo.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function removeCriterionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await removeCriterion(getDb(), await requireAdmin("seal.criteria.manage"), str(fd, "id"));
    return done("Critério removido.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function submitVersionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await submitSealVersion(getDb(), await requireAdmin("seal.criteria.manage"), str(fd, "id"));
    return done("Enviada para aprovação do superadministrador.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function reviewVersionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const approve = str(fd, "approve") === "true";
    await reviewSealVersion(getDb(), await requireAdmin("seal.criteria.approve"), str(fd, "id"), approve);
    return done(approve ? "Versão aprovada: os critérios estão em vigor." : "Versão devolvida para rascunho.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function deleteVersionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await deleteDraftVersion(getDb(), await requireAdmin("seal.criteria.manage"), str(fd, "id"));
    return done("Rascunho apagado.");
  } catch (e) {
    return errorToFormState(e);
  }
}
