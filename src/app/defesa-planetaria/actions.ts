"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireUser } from "@/modules/accounts/session";
import {
  applyToCampaign,
  completeResource,
  completeVideo,
  setRankingPreference,
  withdrawApplication,
} from "@/modules/planetary-defense";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function applyAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireUser("/defesa-planetaria/campanhas");
    await applyToCampaign(getDb(), actor, {
      campaignId: str(fd, "campaignId"),
      fullName: str(fd, "fullName"),
      note: str(fd, "note"),
    });
    revalidatePath("/defesa-planetaria", "layout");
    return {
      status: "success",
      message: "Inscrição enviada! A coordenação vai analisar e avisar você aqui na plataforma.",
    };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function withdrawAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireUser("/defesa-planetaria/meu-programa");
    await withdrawApplication(getDb(), actor, str(fd, "campaignId"));
    revalidatePath("/defesa-planetaria", "layout");
    return { status: "success", message: "Inscrição cancelada." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function completeVideoAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireUser("/defesa-planetaria/treinamento");
    const r = await completeVideo(getDb(), actor, str(fd, "videoId"));
    revalidatePath("/defesa-planetaria", "layout");
    const extra = r.achievements.length ? ` Nova conquista: ${r.achievements.join(", ")}!` : "";
    return { status: "success", message: `Vídeo concluído${r.points ? ` (+${r.points} XP)` : ""}.${extra}` };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function completeResourceAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireUser("/defesa-planetaria/biblioteca");
    const r = await completeResource(getDb(), actor, str(fd, "resourceId"));
    revalidatePath("/defesa-planetaria", "layout");
    return { status: "success", message: `Material concluído${r.points ? ` (+${r.points} XP)` : ""}.` };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function rankingPreferenceAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireUser("/defesa-planetaria/meu-programa");
    const show = str(fd, "show") === "1";
    await setRankingPreference(getDb(), actor, show);
    revalidatePath("/defesa-planetaria", "layout");
    return { status: "success", message: show ? "Você aparece no ranking." : "Você não aparece mais no ranking." };
  } catch (e) {
    return errorToFormState(e);
  }
}
