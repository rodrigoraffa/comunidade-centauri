"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getPaymentProvider } from "@/lib/payments";
import { getCurrentActor, getSessionEmail } from "@/modules/accounts/session";
import { purchase, setAutoRenew, simulatePayment } from "@/modules/affiliations";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function purchaseAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let paymentId: string;
  try {
    const actor = await getCurrentActor();
    const email = (await getSessionEmail()) ?? "";
    const result = await purchase(
      getDb(),
      getPaymentProvider(),
      actor,
      {
        planId: str(fd, "planId"),
        holder: str(fd, "holder"),
        method: str(fd, "method") as "pix",
        autoRenew: fd.get("autoRenew") === "on",
      },
      { email },
    );
    paymentId = result.paymentId;
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/filiacao/pagamento/${paymentId}`);
}

export async function simulatePaymentAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const outcome = str(fd, "outcome") === "failed" ? "failed" : "paid";
    await simulatePayment(getDb(), getPaymentProvider(), await getCurrentActor(), str(fd, "paymentId"), outcome);
    revalidatePath("/", "layout");
    return {
      status: "success",
      message: outcome === "paid" ? "Pagamento simulado como aprovado." : "Pagamento simulado como recusado.",
    };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function autoRenewAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const on = str(fd, "on") === "true";
    await setAutoRenew(getDb(), await getCurrentActor(), str(fd, "affiliationId"), on);
    revalidatePath("/conta/filiacoes");
    return { status: "success", message: on ? "Renovação automática ligada." : "Renovação automática desligada." };
  } catch (e) {
    return errorToFormState(e);
  }
}
