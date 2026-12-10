"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/adapters/supabase/server";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { updateOwnProfile } from "@/modules/accounts";
import { getCurrentActor } from "@/modules/accounts/session";
import { recordAudit } from "@/modules/audit";

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await getCurrentActor();
    await updateOwnProfile(getDb(), actor, {
      displayName: String(formData.get("displayName") ?? ""),
      fullName: String(formData.get("fullName") ?? ""),
      municipalityIbge: String(formData.get("municipalityIbge") ?? ""),
      bio: String(formData.get("bio") ?? ""),
      profilePublic: formData.get("profilePublic") === "on",
    });
    revalidatePath("/conta");
    return { status: "success", message: "Perfil atualizado." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export interface EnrollState extends FormState {
  factorId?: string;
  qrCode?: string;
  secret?: string;
}

/** Inicia o cadastro de um autenticador (TOTP). */
export async function startMfaEnrollAction(): Promise<EnrollState> {
  const actor = await getCurrentActor();
  if (!actor.userId) return { status: "error", message: "Entre novamente." };
  const supabase = await createSupabaseServerClient();
  // Remove tentativas anteriores não concluídas.
  const { data: list } = await supabase.auth.mfa.listFactors();
  for (const f of list?.all ?? []) {
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `App ${Date.now()}` });
  if (error || !data) {
    console.error("mfa.enroll", error?.code, error?.message);
    return { status: "error", message: "Não foi possível iniciar a verificação em duas etapas." };
  }
  return { status: "idle", factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

/** Confirma o autenticador com o primeiro código. */
export async function confirmMfaEnrollAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const actor = await getCurrentActor();
  if (!actor.userId) return { status: "error", message: "Entre novamente." };
  const factorId = String(formData.get("factorId") ?? "");
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { status: "error", fieldErrors: { code: ["Digite os 6 números do aplicativo."] } };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { status: "error", fieldErrors: { code: ["Código inválido ou expirado."] } };
  await recordAudit(getDb(), {
    actorId: actor.userId,
    action: "auth.mfa_enroll",
    targetType: "user",
    targetId: actor.userId,
  });
  revalidatePath("/conta/seguranca");
  return { status: "success", message: "Verificação em duas etapas ativada." };
}
