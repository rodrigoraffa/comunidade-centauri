"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getCurrentActor, requireAdmin } from "@/modules/accounts/session";
import { confirmAttachment, createTicket, prepareAttachment, replyToTicket, updateTicket } from "@/modules/support";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

function storageOrFail() {
  const s = getFileStorage("tickets");
  if (!s) throw new DomainError("storage_off", "O envio de anexos ainda não foi configurado neste ambiente.");
  return s;
}

export async function createTicketAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let id: string;
  try {
    const t = await createTicket(getDb(), await getCurrentActor(), {
      category: str(fd, "category") as "other",
      subject: str(fd, "subject"),
      body: str(fd, "body"),
    });
    id = t.id;
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/suporte/${id}`);
}

export async function replyTicketAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await replyToTicket(getDb(), await getCurrentActor(), {
      ticketId: str(fd, "ticketId"),
      body: str(fd, "body"),
      internal: fd.get("internal") === "on",
    });
    revalidatePath(`/suporte/${str(fd, "ticketId")}`);
    return { status: "success", message: "Mensagem enviada." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function updateTicketAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await updateTicket(getDb(), await requireAdmin("ticket.manage"), {
      ticketId: str(fd, "ticketId"),
      status: str(fd, "status") as "open",
      assignedTo: str(fd, "assignedTo"),
      resolution: str(fd, "resolution"),
    });
    revalidatePath(`/suporte/${str(fd, "ticketId")}`);
    return { status: "success", message: "Chamado atualizado." };
  } catch (e) {
    return errorToFormState(e);
  }
}

type UploadStep = { ok: true; path: string; signedUrl: string } | { ok: false; message: string };

export async function prepareAttachmentAction(ticketId: string, fileName: string, size: number): Promise<UploadStep> {
  try {
    const r = await prepareAttachment(getDb(), storageOrFail(), await getCurrentActor(), { ticketId, fileName, size });
    return { ok: true, path: r.path, signedUrl: r.signedUrl };
  } catch (e) {
    return { ok: false, message: errorToFormState(e).message ?? "Falha ao preparar o envio." };
  }
}

export async function confirmAttachmentAction(
  ticketId: string,
  path: string,
  originalName: string,
): Promise<FormState> {
  try {
    await confirmAttachment(getDb(), storageOrFail(), await getCurrentActor(), { ticketId, path, originalName });
    revalidatePath(`/suporte/${ticketId}`);
    return { status: "success", message: `${originalName} anexado.` };
  } catch (e) {
    return errorToFormState(e);
  }
}
