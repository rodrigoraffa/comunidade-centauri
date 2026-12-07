"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getCurrentActor, requireAdmin } from "@/modules/accounts/session";
import {
  confirmUpload,
  createMaterial,
  prepareUpload,
  removeFile,
  reviewMaterial,
  setMaterialFeatured,
  setMaterialStatus,
  submitForReview,
  updateMaterial,
  type MaterialInput,
} from "@/modules/library";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

function readMaterial(fd: FormData): MaterialInput {
  return {
    kind: str(fd, "kind") as "library",
    title: str(fd, "title"),
    summary: str(fd, "summary"),
    body: str(fd, "body"),
    billOfMaterials: str(fd, "billOfMaterials"),
    categoryId: str(fd, "categoryId"),
    educationLevel: str(fd, "educationLevel"),
    olympiad: str(fd, "olympiad"),
    tags: str(fd, "tags"),
    access: (str(fd, "access") || "public") as "public",
    authorCredit: str(fd, "authorCredit"),
    license: str(fd, "license"),
    videoUrl: str(fd, "videoUrl"),
  };
}

function storageOrFail() {
  const s = getFileStorage();
  if (!s) throw new DomainError("storage_off", "O envio de arquivos ainda não foi configurado neste ambiente.");
  return s;
}

export async function createMaterialAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let slug: string;
  try {
    const m = await createMaterial(getDb(), await getCurrentActor(), readMaterial(fd));
    slug = m.slug;
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/biblioteca/${slug}/editar`);
}

export async function updateMaterialAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const { slug } = await updateMaterial(getDb(), await getCurrentActor(), str(fd, "id"), readMaterial(fd));
    revalidatePath(`/biblioteca/${slug}`, "layout");
    return { status: "success", message: "Dados salvos." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function submitMaterialAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await submitForReview(getDb(), await getCurrentActor(), str(fd, "id"));
    revalidatePath("/biblioteca", "layout");
    return { status: "success", message: "Enviado para revisão da equipe Centauri. Você será avisado." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function setMaterialStatusAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const status = str(fd, "status") as "published";
    await setMaterialStatus(getDb(), await requireAdmin("material.approve"), { id: str(fd, "id"), status });
    revalidatePath("/", "layout");
    return {
      status: "success",
      message: status === "published" ? "Publicado." : status === "archived" ? "Arquivado." : "Voltou a rascunho.",
    };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function setMaterialFeaturedAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const featured = str(fd, "featured") === "true";
    await setMaterialFeatured(getDb(), await requireAdmin("material.approve"), str(fd, "id"), featured);
    revalidatePath("/", "layout");
    return { status: "success", message: featured ? "Destacado." : "Destaque retirado." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function reviewMaterialAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const approve = str(fd, "approve") === "true";
    await reviewMaterial(getDb(), await requireAdmin("material.approve"), {
      id: str(fd, "id"),
      approve,
      note: str(fd, "note") || undefined,
      access: (str(fd, "access") || undefined) as "public" | undefined,
    });
    revalidatePath("/", "layout");
    return { status: "success", message: approve ? "Material publicado." : "Devolvido com orientação." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function removeFileAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await removeFile(getDb(), storageOrFail(), await getCurrentActor(), str(fd, "fileId"));
    revalidatePath("/biblioteca", "layout");
    return { status: "success", message: "Arquivo removido." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export type UploadStep = { ok: true; path: string; signedUrl: string } | { ok: false; message: string };

/** Passo 1 do envio (chamado pelo componente de envio). */
export async function prepareUploadAction(materialId: string, fileName: string, size: number): Promise<UploadStep> {
  try {
    const r = await prepareUpload(getDb(), storageOrFail(), await getCurrentActor(), { materialId, fileName, size });
    return { ok: true, path: r.path, signedUrl: r.signedUrl };
  } catch (e) {
    return { ok: false, message: errorToFormState(e).message ?? "Falha ao preparar o envio." };
  }
}

/** Passo 2: verificação do conteúdo no servidor. */
export async function confirmUploadAction(materialId: string, path: string, originalName: string): Promise<FormState> {
  try {
    await confirmUpload(getDb(), storageOrFail(), await getCurrentActor(), { materialId, path, originalName });
    revalidatePath("/biblioteca", "layout");
    return { status: "success", message: `${originalName} enviado.` };
  } catch (e) {
    return errorToFormState(e);
  }
}
