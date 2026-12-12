"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/modules/accounts/session";
import { deleteFaq, saveFaq, saveSupporterSettings } from "@/modules/site";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

function done(message: string): FormState {
  revalidatePath("/admin/paginas");
  revalidatePath("/apoiador");
  revalidatePath("/planos");
  revalidatePath("/cadastrar-organizacao");
  return { status: "success", message };
}

export async function saveSettingsAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("site.manage");
    await saveSupporterSettings(getDb(), actor, {
      instagramSubscribeUrl: str(fd, "instagramSubscribeUrl"),
      supporterPriceNote: str(fd, "supporterPriceNote"),
    });
    return done("Configurações salvas.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function saveFaqAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("site.manage");
    const id = str(fd, "id") || null;
    await saveFaq(getDb(), actor, id, {
      page: str(fd, "page") as never,
      question: str(fd, "question"),
      answer: str(fd, "answer"),
      position: str(fd, "position") || "0",
      published: fd.get("published") === "on",
    });
    return done(id ? "Pergunta atualizada." : "Pergunta criada.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function deleteFaqAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("site.manage");
    await deleteFaq(getDb(), actor, str(fd, "id"));
    return done("Pergunta apagada.");
  } catch (e) {
    return errorToFormState(e);
  }
}
