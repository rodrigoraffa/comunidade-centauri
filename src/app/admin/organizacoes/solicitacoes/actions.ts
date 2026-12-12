"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/modules/accounts/session";
import {
  approveRequest,
  createFormLink,
  rejectRequest,
  requestChanges,
  saveAdminNotes,
  startReview,
} from "@/modules/organization-requests";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const BASE = "/admin/organizacoes/solicitacoes";

function refresh(id?: string) {
  revalidatePath(BASE);
  if (id) revalidatePath(`${BASE}/${id}`);
}

const reviewer = () => requireAdmin("organization_request.review");

/** Gera o link do formulário; ele aparece uma única vez, na mensagem de sucesso. */
export async function createLinkAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const requestId = str(fd, "requestId");
    const input = requestId
      ? { requestId }
      : { orgName: str(fd, "orgName"), contactName: str(fd, "contactName"), contactEmail: str(fd, "contactEmail") };
    const r = await createFormLink(getDb(), await reviewer(), input);
    refresh(r.requestId);
    const until = r.expiresAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
    return {
      status: "success",
      message: `Link gerado (vale até ${until}). Copie agora, ele não aparece de novo: ${siteUrl(r.path)}`,
    };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function startReviewAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await startReview(getDb(), await reviewer(), { requestId: str(fd, "requestId") });
    refresh(str(fd, "requestId"));
    return { status: "success", message: "Solicitação em análise." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function requestChangesAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await requestChanges(getDb(), await reviewer(), { requestId: str(fd, "requestId"), message: str(fd, "message") });
    refresh(str(fd, "requestId"));
    return { status: "success", message: "Ajustes pedidos ao responsável." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function saveNotesAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await saveAdminNotes(getDb(), await reviewer(), { requestId: str(fd, "requestId"), notes: str(fd, "notes") });
    refresh(str(fd, "requestId"));
    return { status: "success", message: "Observações salvas." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function rejectAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await rejectRequest(getDb(), await reviewer(), { requestId: str(fd, "requestId"), note: str(fd, "note") });
    refresh(str(fd, "requestId"));
    return { status: "success", message: "Solicitação recusada." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function approveAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const org = await approveRequest(getDb(), await reviewer(), {
      requestId: str(fd, "requestId"),
      note: str(fd, "note"),
    });
    refresh(str(fd, "requestId"));
    revalidatePath("/organizacoes");
    revalidatePath("/admin/organizacoes");
    return { status: "success", message: `Aprovada. Organização criada em /o/${org.slug}.` };
  } catch (e) {
    return errorToFormState(e);
  }
}
