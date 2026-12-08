"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getCurrentActor } from "@/modules/accounts/session";
import { createWizardSession, deleteWizardSession } from "@/modules/wizard";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const all = (fd: FormData, k: string) => fd.getAll(k).map(String);

export async function createWizardAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let id: string;
  try {
    const row = await createWizardSession(getDb(), await getCurrentActor(), {
      title: str(fd, "title"),
      institutionType: str(fd, "institutionType") as "other",
      ageRange: str(fd, "ageRange") as "mixed",
      schoolLevel: str(fd, "schoolLevel") as "none",
      areas: all(fd, "areas") as "astronomy"[],
      participants: str(fd, "participants") as "up_to_10",
      resources: all(fd, "resources") as "telescope"[],
      infrastructure: all(fd, "infrastructure") as "classroom"[],
      teacherAvailability: str(fd, "teacherAvailability") as "none",
      goals: all(fd, "goals") as "olympiads"[],
      olympiads: str(fd, "olympiads") as "none",
      practical: str(fd, "practical") as "none",
      experience: str(fd, "experience") as "none",
    });
    id = row.id;
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/assistente/${id}`);
}

export async function deleteWizardAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await deleteWizardSession(getDb(), await getCurrentActor(), str(fd, "id"));
  } catch (e) {
    return errorToFormState(e);
  }
  revalidatePath("/assistente");
  redirect("/assistente");
}
