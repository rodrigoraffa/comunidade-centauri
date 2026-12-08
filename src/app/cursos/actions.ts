"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getPaymentProvider } from "@/lib/payments";
import { getCurrentActor, getSessionEmail } from "@/modules/accounts/session";
import { cancelMyRegistration, register } from "@/modules/courses";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function registerAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let paymentId: string | null;
  try {
    const actor = await getCurrentActor();
    const result = await register(
      getDb(),
      getPaymentProvider(),
      actor,
      { offeringId: str(fd, "offeringId"), method: (str(fd, "method") || undefined) as "pix" | undefined },
      { name: "", email: (await getSessionEmail()) ?? "" },
    );
    paymentId = result.paymentId;
  } catch (e) {
    return errorToFormState(e);
  }
  if (paymentId) redirect(`/filiacao/pagamento/${paymentId}`);
  revalidatePath(`/cursos/${str(fd, "slug")}`);
  return { status: "success", message: "Inscrição confirmada." };
}

export async function cancelRegistrationAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await cancelMyRegistration(getDb(), await getCurrentActor(), str(fd, "registrationId"));
  } catch (e) {
    return errorToFormState(e);
  }
  revalidatePath(`/cursos/${str(fd, "slug")}`);
  revalidatePath("/conta/cursos");
  return { status: "success", message: "Inscrição cancelada." };
}
