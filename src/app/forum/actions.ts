"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getCurrentActor } from "@/modules/accounts/session";
import { createTopic, deleteOwnPost, editPost, replyToTopic, setTopicLocked } from "@/modules/forums";
import { createReport } from "@/modules/moderation";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function createTopicAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let id: string;
  try {
    const topic = await createTopic(getDb(), await getCurrentActor(), {
      forumId: str(fd, "forumId"),
      title: str(fd, "title"),
      body: str(fd, "body"),
    });
    id = topic.id;
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/forum/t/${id}`);
}

export async function replyAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const topicId = str(fd, "topicId");
    await replyToTopic(getDb(), await getCurrentActor(), { topicId, body: str(fd, "body") });
    revalidatePath(`/forum/t/${topicId}`);
    return { status: "success", message: "Resposta publicada." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function editPostAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const { topicId } = await editPost(getDb(), await getCurrentActor(), {
      postId: str(fd, "postId"),
      body: str(fd, "body"),
    });
    revalidatePath(`/forum/t/${topicId}`);
    return { status: "success", message: "Mensagem editada." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function deletePostAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const { topicId } = await deleteOwnPost(getDb(), await getCurrentActor(), str(fd, "postId"));
    revalidatePath(`/forum/t/${topicId}`);
    return { status: "success", message: "Mensagem apagada." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function lockTopicAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const topicId = str(fd, "topicId");
    const locked = str(fd, "locked") === "true";
    await setTopicLocked(getDb(), await getCurrentActor(), { topicId, locked });
    revalidatePath(`/forum/t/${topicId}`);
    return { status: "success", message: locked ? "Tópico fechado para respostas." : "Tópico reaberto." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function reportAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const result = await createReport(getDb(), await getCurrentActor(), {
      targetType: str(fd, "targetType") as "post",
      targetId: str(fd, "targetId"),
      reason: str(fd, "reason") as "spam",
      details: str(fd, "details") || undefined,
    });
    // Sem revalidar: a confirmação fica visível; o conteúdo oculto aparece ao recarregar.
    return {
      status: "success",
      message: result.hidden
        ? "Denúncia recebida. O conteúdo foi ocultado enquanto a moderação analisa."
        : "Denúncia recebida. A moderação vai analisar.",
    };
  } catch (e) {
    return errorToFormState(e);
  }
}
