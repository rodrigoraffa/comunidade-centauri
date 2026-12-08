"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getPaymentProvider } from "@/lib/payments";
import { requireAdmin } from "@/modules/accounts/session";
import { refundPayment } from "@/modules/affiliations";

export async function refundAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await refundPayment(getDb(), getPaymentProvider(), await requireAdmin("finance.refund"), {
      paymentId: String(fd.get("paymentId") ?? ""),
      reason: String(fd.get("reason") ?? ""),
    });
    revalidatePath("/admin/financeiro");
    return { status: "success", message: "Reembolsado; filiação cancelada." };
  } catch (e) {
    return errorToFormState(e);
  }
}
