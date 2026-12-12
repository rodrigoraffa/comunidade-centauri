"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { clientIp } from "@/modules/accounts";
import { getCurrentActor } from "@/modules/accounts/session";
import {
  confirmRequestFile,
  prepareRequestFile,
  removeRequestFile,
  submitContact,
  submitForm,
} from "@/modules/organization-requests";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

function storageOrFail() {
  const s = getFileStorage("organization-requests");
  if (!s) throw new DomainError("storage_unavailable", "O envio de arquivos não está disponível neste ambiente.");
  return s;
}

export async function contactAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await submitContact(
      getDb(),
      await getCurrentActor(),
      {
        contactName: str(fd, "contactName"),
        contactEmail: str(fd, "contactEmail"),
        orgName: str(fd, "orgName"),
        city: str(fd, "city"),
        state: str(fd, "state") as never,
        contactMessage: str(fd, "contactMessage"),
        trap: str(fd, "company"),
      },
      { ip: clientIp(await headers()) },
    );
    // Mesma resposta para envio aceito ou descartado pelo campo-armadilha.
    return { status: "success", message: "Pedido recebido. O Clube Centauri vai entrar em contato." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function submitFormAction(token: string, _prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await submitForm(getDb(), await getCurrentActor(), token, {
      orgName: str(fd, "orgName"),
      kind: str(fd, "kind") as never,
      linkedInstitution: str(fd, "linkedInstitution"),
      city: str(fd, "city"),
      state: str(fd, "state") as never,
      website: str(fd, "website"),
      socialLinks: str(fd, "socialLinks"),
      leaderFullName: str(fd, "leaderFullName"),
      leaderEmail: str(fd, "leaderEmail"),
      leaderPhone: str(fd, "leaderPhone"),
      leaderRole: str(fd, "leaderRole"),
      leaderRelationship: str(fd, "leaderRelationship"),
      scienceAreas: fd.getAll("scienceAreas").map(String) as never,
      description: str(fd, "description"),
      foundedOn: str(fd, "foundedOn"),
      approxMembers: str(fd, "approxMembers"),
      projects: str(fd, "projects"),
      competitions: str(fd, "competitions"),
      confirm: (fd.get("confirm") === "on") as true,
    });
    revalidatePath("/organizacoes/minhas");
    return { status: "success", message: "Formulário enviado. A administração do Clube Centauri vai analisar." };
  } catch (e) {
    return errorToFormState(e);
  }
}

type UploadStep = { ok: true; path: string; signedUrl: string } | { ok: false; message: string };

export async function prepareFileAction(token: string, fileName: string, size: number): Promise<UploadStep> {
  try {
    const r = await prepareRequestFile(getDb(), storageOrFail(), await getCurrentActor(), token, { fileName, size });
    return { ok: true, path: r.path, signedUrl: r.signedUrl };
  } catch (e) {
    return { ok: false, message: errorToFormState(e).message ?? "Falha ao preparar o envio." };
  }
}

export async function confirmFileAction(token: string, path: string, originalName: string): Promise<FormState> {
  try {
    await confirmRequestFile(getDb(), storageOrFail(), await getCurrentActor(), token, { path, originalName });
    revalidatePath(`/cadastrar-organizacao/formulario/${token}`);
    return { status: "success", message: `${originalName} enviado.` };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function removeFileAction(token: string, _prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await removeRequestFile(getDb(), storageOrFail(), await getCurrentActor(), token, str(fd, "fileId"));
    revalidatePath(`/cadastrar-organizacao/formulario/${token}`);
    return { status: "success", message: "Arquivo removido." };
  } catch (e) {
    return errorToFormState(e);
  }
}
