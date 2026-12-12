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
  removeRequestLogo,
  setRequestLogo,
  submitContact,
  submitForm,
} from "@/modules/organization-requests";
import { MAX_LOGO_BYTES } from "@/modules/organizations";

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

export async function submitFormAction(requestId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await submitForm(getDb(), await getCurrentActor(), requestId, {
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
    revalidatePath(`/cadastrar-organizacao/solicitacao/${requestId}`);
    return { status: "success", message: "Missão cumprida! A administração do Clube Centauri vai analisar." };
  } catch (e) {
    return errorToFormState(e);
  }
}

type UploadStep = { ok: true; path: string; signedUrl: string } | { ok: false; message: string };

export async function prepareFileAction(requestId: string, fileName: string, size: number): Promise<UploadStep> {
  try {
    const r = await prepareRequestFile(getDb(), storageOrFail(), await getCurrentActor(), requestId, {
      fileName,
      size,
    });
    return { ok: true, path: r.path, signedUrl: r.signedUrl };
  } catch (e) {
    return { ok: false, message: errorToFormState(e).message ?? "Falha ao preparar o envio." };
  }
}

export async function confirmFileAction(requestId: string, path: string, originalName: string): Promise<FormState> {
  try {
    await confirmRequestFile(getDb(), storageOrFail(), await getCurrentActor(), requestId, { path, originalName });
    revalidatePath(`/cadastrar-organizacao/solicitacao/${requestId}`);
    return { status: "success", message: `${originalName} enviado.` };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function removeFileAction(requestId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await removeRequestFile(getDb(), storageOrFail(), await getCurrentActor(), requestId, str(fd, "fileId"));
    revalidatePath(`/cadastrar-organizacao/solicitacao/${requestId}`);
    return { status: "success", message: "Arquivo removido." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function setLogoAction(requestId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const file = fd.get("logo");
    if (!(file instanceof File) || file.size === 0) {
      return { status: "error", message: "Escolha uma imagem.", fieldErrors: { logo: ["Escolha uma imagem."] } };
    }
    // Arquivo grande demais nem é lido; a mensagem vem da verificação do módulo.
    const bytes =
      file.size > MAX_LOGO_BYTES ? new Uint8Array(MAX_LOGO_BYTES + 1) : new Uint8Array(await file.arrayBuffer());
    await setRequestLogo(getDb(), await getCurrentActor(), requestId, { storage: getFileStorage("logos"), bytes });
    revalidatePath(`/cadastrar-organizacao/solicitacao/${requestId}`);
    return { status: "success", message: "Logo enviado." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function removeLogoAction(requestId: string): Promise<FormState> {
  try {
    await removeRequestLogo(getDb(), getFileStorage("logos"), await getCurrentActor(), requestId);
    revalidatePath(`/cadastrar-organizacao/solicitacao/${requestId}`);
    return { status: "success", message: "Logo removido." };
  } catch (e) {
    return errorToFormState(e);
  }
}
