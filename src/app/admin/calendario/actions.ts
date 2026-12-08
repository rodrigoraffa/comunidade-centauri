"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/modules/accounts/session";
import { createCalendarEvent, setCalendarEventHidden } from "@/modules/calendar";

/** Converte "AAAA-MM-DDTHH:MM" (horário de Brasília) em instante. */
function brasilia(v: FormDataEntryValue | null) {
  const s = String(v ?? "");
  return s ? `${s}:00-03:00` : "";
}

export async function createCalendarEventAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("calendar.manage");
    await createCalendarEvent(getDb(), actor, {
      kind: String(fd.get("kind") ?? "") as "observation",
      title: String(fd.get("title") ?? ""),
      description: String(fd.get("description") ?? "") || undefined,
      startsAt: brasilia(fd.get("startsAt")),
      endsAt: brasilia(fd.get("endsAt")),
      locationNote: String(fd.get("locationNote") ?? "") || undefined,
    });
    revalidatePath("/calendario");
    revalidatePath("/admin/calendario");
    return { status: "success", message: "Evento cadastrado." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function toggleCalendarEventAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("calendar.manage");
    const hidden = String(fd.get("hidden")) === "true";
    await setCalendarEventHidden(getDb(), actor, String(fd.get("id") ?? ""), hidden);
    revalidatePath("/calendario");
    revalidatePath("/admin/calendario");
    return { status: "success", message: hidden ? "Ocultado." : "Visível." };
  } catch (e) {
    return errorToFormState(e);
  }
}
