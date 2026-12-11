"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/modules/accounts/session";
import {
  approveSupporterRequest,
  reactivateSupporter,
  rejectSupporterRequest,
  renewSupporter,
  suspendSupporter,
} from "@/modules/supporters";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

function done(message: string): FormState {
  revalidatePath("/admin/apoiadores");
  return { status: "success", message };
}

export async function approveSupporterAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("supporters.manage");
    await approveSupporterRequest(getDb(), actor, { requestId: str(fd, "requestId"), note: str(fd, "note") });
    return done("Aprovado. O acesso de Membro Apoiador já está liberado.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function rejectSupporterAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("supporters.manage");
    await rejectSupporterRequest(getDb(), actor, { requestId: str(fd, "requestId"), note: str(fd, "note") });
    return done("Pedido recusado. A pessoa foi avisada.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function renewSupporterAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("supporters.manage");
    await renewSupporter(getDb(), actor, { affiliationId: str(fd, "affiliationId") });
    return done("Renovado por mais um período.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function suspendSupporterAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("supporters.manage");
    await suspendSupporter(getDb(), actor, { affiliationId: str(fd, "affiliationId"), reason: str(fd, "reason") });
    return done("Suspenso. O acesso exclusivo foi retirado.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function reactivateSupporterAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("supporters.manage");
    const { expired } = await reactivateSupporter(getDb(), actor, { affiliationId: str(fd, "affiliationId") });
    return done(expired ? "Suspensão retirada, mas o período já tinha acabado: use Renovar." : "Reativado.");
  } catch (e) {
    return errorToFormState(e);
  }
}
