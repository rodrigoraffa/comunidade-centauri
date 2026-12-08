"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getCurrentActor, requireAdmin } from "@/modules/accounts/session";
import {
  appealApplication,
  assignEvaluator,
  confirmSealAttachment,
  decideApplication,
  declareNoConflict,
  declineReview,
  prepareSealAttachment,
  removeSealAttachment,
  saveEvidence,
  saveReview,
  screenApplication,
  setAwardStatus,
  startApplication,
  submitApplication,
  withdrawApplication,
  type Score,
} from "@/modules/seal";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
type UploadStep = { ok: true; path: string; signedUrl: string } | { ok: false; message: string };

function storageOrFail() {
  const s = getFileStorage("seal");
  if (!s) throw new DomainError("storage_off", "O envio de arquivos ainda não foi configurado neste ambiente.");
  return s;
}

function refresh(id: string, message: string): FormState {
  revalidatePath(`/selo/pedido/${id}`);
  revalidatePath("/selo");
  revalidatePath("/admin/selo");
  return { status: "success", message };
}

export async function startApplicationAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let id: string;
  try {
    const a = await startApplication(getDb(), await getCurrentActor(), str(fd, "schoolId"));
    id = a.id;
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/selo/pedido/${id}`);
}

export async function saveEvidenceAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await saveEvidence(getDb(), await getCurrentActor(), {
      applicationId: str(fd, "applicationId"),
      criterionId: str(fd, "criterionId"),
      description: str(fd, "description"),
    });
    return refresh(str(fd, "applicationId"), "Evidência salva.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function submitApplicationAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await submitApplication(getDb(), await getCurrentActor(), str(fd, "id"));
    return refresh(str(fd, "id"), "Pedido enviado para a equipe Centauri.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function withdrawApplicationAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await withdrawApplication(getDb(), await getCurrentActor(), str(fd, "id"));
    return refresh(str(fd, "id"), "Pedido retirado.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function appealAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await appealApplication(getDb(), await getCurrentActor(), { id: str(fd, "id"), text: str(fd, "text") });
    return refresh(str(fd, "id"), "Recurso enviado.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function prepareSealAttachmentAction(
  applicationId: string,
  fileName: string,
  size: number,
): Promise<UploadStep> {
  try {
    const r = await prepareSealAttachment(getDb(), storageOrFail(), await getCurrentActor(), {
      applicationId,
      fileName,
      size,
    });
    return { ok: true, path: r.path, signedUrl: r.signedUrl };
  } catch (e) {
    return { ok: false, message: errorToFormState(e).message ?? "Falha ao preparar o envio." };
  }
}

export async function confirmSealAttachmentAction(
  applicationId: string,
  path: string,
  originalName: string,
): Promise<FormState> {
  try {
    await confirmSealAttachment(getDb(), storageOrFail(), await getCurrentActor(), {
      applicationId,
      path,
      originalName,
    });
    return refresh(applicationId, `${originalName} anexado.`);
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function removeSealAttachmentAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await removeSealAttachment(getDb(), storageOrFail(), await getCurrentActor(), str(fd, "attachmentId"));
    return refresh(str(fd, "applicationId"), "Arquivo removido.");
  } catch (e) {
    return errorToFormState(e);
  }
}

// Avaliador ----------------------------------------------------------------------

export async function declareNoConflictAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await declareNoConflict(getDb(), await requireAdmin(), str(fd, "reviewId"));
    return refresh(str(fd, "applicationId"), "Declaração registrada.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function declineReviewAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await declineReview(getDb(), await requireAdmin(), str(fd, "reviewId"), str(fd, "reason"));
  } catch (e) {
    return errorToFormState(e);
  }
  revalidatePath("/selo");
  redirect("/selo");
}

export async function saveReviewAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const scores: Record<string, Score> = {};
    const comments: Record<string, string> = {};
    for (const [k, v] of fd.entries()) {
      if (typeof v !== "string") continue;
      if (k.startsWith("score:") && ["0", "1", "2"].includes(v)) scores[k.slice(6)] = Number(v) as Score;
      if (k.startsWith("comment:")) comments[k.slice(8)] = v;
    }
    const submit = fd.get("final") === "on";
    const r = await saveReview(getDb(), await requireAdmin(), {
      reviewId: str(fd, "reviewId"),
      scores,
      comments,
      opinion: str(fd, "opinion"),
      submit,
    });
    return refresh(
      str(fd, "applicationId"),
      submit ? `Avaliação enviada (${r.total} pontos).` : `Rascunho salvo (${r.total} pontos até agora).`,
    );
  } catch (e) {
    return errorToFormState(e);
  }
}

// Equipe Centauri -------------------------------------------------------------------

export async function screenAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const accept = str(fd, "accept") === "true";
    await screenApplication(getDb(), await requireAdmin("seal.manage"), {
      id: str(fd, "id"),
      accept,
      note: str(fd, "note"),
    });
    return refresh(str(fd, "id"), accept ? "Pedido aceito para avaliação." : "Pedido devolvido à escola.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function assignEvaluatorAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await assignEvaluator(getDb(), await requireAdmin("seal.manage"), {
      applicationId: str(fd, "id"),
      evaluatorId: str(fd, "evaluatorId"),
    });
    return refresh(str(fd, "id"), "Avaliador designado.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function decideAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await decideApplication(getDb(), await requireAdmin("seal.manage"), {
      id: str(fd, "id"),
      opinion: str(fd, "opinion"),
    });
    return refresh(str(fd, "id"), "Resultado publicado e escola avisada.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function awardStatusAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await setAwardStatus(getDb(), await requireAdmin("seal.manage"), {
      awardId: str(fd, "awardId"),
      status: str(fd, "status") as "suspended",
      reason: str(fd, "reason"),
    });
    return refresh(str(fd, "applicationId"), "Situação do Selo atualizada.");
  } catch (e) {
    return errorToFormState(e);
  }
}
