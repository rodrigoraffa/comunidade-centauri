"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/adapters/supabase/server";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { safeNextPath } from "@/lib/redirect";
import { parseInput } from "@/lib/validation";
import {
  clearSignInFailures,
  clientIp,
  emailSchema,
  isSignInBlocked,
  loadActor,
  recordSignInFailure,
  newPasswordSchema,
  signInSchema,
  signUpSchema,
  TERMS_VERSION,
} from "@/modules/accounts";
import { recordAudit } from "@/modules/audit";
import { ageOn, minorSignUpFieldsSchema, minorsSignupConfig } from "@/modules/minors";
import { instagramUsername } from "@/modules/supporters";
import { z } from "zod";

const supporterHandleSchema = z.object({ instagramUsername });

const fields = (fd: FormData) => Object.fromEntries(fd.entries());

export async function signUpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const data = parseInput(signUpSchema, fields(formData));
    // Entrada do Membro Apoiador (D-039): volta para /apoiador e guarda o @ informado, que
    // aparece preenchido no pedido. O @ sozinho não libera nada: a equipe aprova.
    const supporterEntry = formData.get("supporterEntry") === "1";
    const rawHandle = String(formData.get("instagramUsername") ?? "").trim();
    const handle =
      supporterEntry && rawHandle ? parseInput(supporterHandleSchema, { instagramUsername: rawHandle }) : null;
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signUp({
      email: data.email,
      password: data.password,
      options: {
        emailRedirectTo: siteUrl(`/auth/confirmar?next=${supporterEntry ? "/apoiador" : "/conta"}`),
        // Lido pelo gatilho handle_new_user, que exige a declaração e registra os consentimentos.
        data: {
          display_name: data.displayName,
          age_18_plus_declaration: true,
          terms_version: TERMS_VERSION,
          ...(handle ? { instagram_username: handle.instagramUsername } : {}),
        },
      },
    });
    if (error) {
      if (error.code === "weak_password") {
        return {
          status: "error",
          fieldErrors: { password: ["Senha fraca. Use letras e números, com 8 ou mais caracteres."] },
        };
      }
      if (error.code === "over_email_send_rate_limit" || error.status === 429) {
        return { status: "error", message: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };
      }
      console.error("signUp", error.code, error.message);
      return { status: "error", message: "Não foi possível concluir o cadastro. Tente novamente." };
    }
    // Mesma resposta para e-mail novo ou já cadastrado (não revela contas existentes).
    return {
      status: "success",
      message: "Quase lá! Enviamos um link de confirmação para o seu e-mail.",
    };
  } catch (e) {
    return errorToFormState(e);
  }
}

/**
 * D-045: cadastro de menor. A conta nasce parada (aguardando o responsável) e só
 * funciona depois da aprovação. Com a chave desligada, recusa aqui e no banco.
 */
export async function signUpMinorAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const config = await minorsSignupConfig(getDb());
    if (!config.enabled || config.minAge >= 18) {
      return { status: "error", message: "O cadastro de menores de 18 anos ainda não está aberto." };
    }
    const raw = fields(formData);
    const base = parseInput(signUpSchema.omit({ ageDeclaration: true }), raw);
    const minor = parseInput(minorSignUpFieldsSchema, raw);
    if (ageOn(minor.birthDate) < config.minAge) {
      return {
        status: "error",
        fieldErrors: { birthDate: [`Por enquanto, o cadastro é a partir de ${config.minAge} anos.`] },
      };
    }
    if (minor.guardianEmail === base.email) {
      return {
        status: "error",
        fieldErrors: { guardianEmail: ["Use o e-mail do seu responsável, diferente do seu."] },
      };
    }
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signUp({
      email: base.email,
      password: base.password,
      options: {
        emailRedirectTo: siteUrl("/auth/confirmar?next=/conta/aguardando-responsavel"),
        // Lido pelo gatilho handle_new_user (confere a chave, a idade e o e-mail do responsável).
        data: {
          display_name: base.displayName,
          minor_birth_date: minor.birthDate,
          guardian_email: minor.guardianEmail,
          terms_version: TERMS_VERSION,
        },
      },
    });
    if (error) {
      if (error.code === "weak_password") {
        return {
          status: "error",
          fieldErrors: { password: ["Senha fraca. Use letras e números, com 8 ou mais caracteres."] },
        };
      }
      if (error.code === "over_email_send_rate_limit" || error.status === 429) {
        return { status: "error", message: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };
      }
      console.error("signUpMinor", error.code, error.message);
      return { status: "error", message: "Não foi possível concluir o cadastro. Tente novamente." };
    }
    return {
      status: "success",
      message: "Quase lá! Enviamos um link de confirmação para o seu e-mail.",
    };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let destination: string;
  try {
    const data = parseInput(signInSchema, fields(formData));
    const keys = { email: data.email, ip: clientIp(await headers()) };
    const tooMany = { status: "error", message: "Muitas tentativas. Aguarde 15 minutos e tente de novo." } as const;
    // Limite próprio por e-mail e por IP (D-038): o do Supabase vê só o IP do servidor.
    if (await isSignInBlocked(getDb(), keys)) return tooMany;
    const supabase = await createSupabaseServerClient();
    const { data: session, error } = await supabase.auth.signInWithPassword({
      email: data.email,
      password: data.password,
    });
    if (error || !session.user) {
      if (error?.status === 429) return tooMany;
      await recordSignInFailure(getDb(), keys);
      return { status: "error", message: "E-mail ou senha incorretos, ou e-mail ainda não confirmado." };
    }
    await clearSignInFailures(getDb(), data.email);
    const actor = await loadActor(getDb(), session.user.id);
    if (actor.status === "blocked") {
      await supabase.auth.signOut();
      return { status: "error", message: "Esta conta está bloqueada. Fale com a equipe Centauri pelo suporte." };
    }
    await recordAudit(getDb(), {
      actorId: session.user.id,
      action: "auth.sign_in",
      targetType: "user",
      targetId: session.user.id,
    });

    destination =
      actor.status === "pending_guardian" ? "/conta/aguardando-responsavel" : safeNextPath(formData.get("next"));
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      destination = `/entrar/verificacao?next=${encodeURIComponent(destination)}`;
    }
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(destination);
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function requestPasswordResetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const data = parseInput(emailSchema, fields(formData));
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.resetPasswordForEmail(data.email, {
      redirectTo: siteUrl("/auth/confirmar?next=/redefinir-senha"),
    });
    if (error && error.status === 429) {
      return { status: "error", message: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };
    }
    if (error) console.error("resetPassword", error.code, error.message);
    // Resposta igual exista ou não a conta.
    return {
      status: "success",
      message: "Se houver uma conta com esse e-mail, enviaremos um link para criar uma nova senha.",
    };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function updatePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const data = parseInput(newPasswordSchema, fields(formData));
    const supabase = await createSupabaseServerClient();
    const { data: claims } = await supabase.auth.getClaims();
    const userId = claims?.claims?.sub;
    if (!userId) return { status: "error", message: "O link expirou. Peça um novo link de recuperação." };
    const { error } = await supabase.auth.updateUser({ password: data.password });
    if (error) {
      if (error.code === "same_password") return { status: "error", message: "Use uma senha diferente da atual." };
      if (error.code === "weak_password") return { status: "error", fieldErrors: { password: ["Senha fraca."] } };
      if (error.code === "insufficient_aal") {
        return { status: "error", message: "Confirme o código do seu autenticador antes de trocar a senha." };
      }
      if (error.code === "reauthentication_needed") {
        return {
          status: "error",
          message: "Por segurança, entre de novo ou use o link de recuperação para trocar a senha.",
        };
      }
      console.error("updatePassword", error.code, error.message);
      return { status: "error", message: "Não foi possível alterar a senha." };
    }
    await recordAudit(getDb(), {
      actorId: userId,
      action: "auth.password_change",
      targetType: "user",
      targetId: userId,
    });
    return { status: "success", message: "Senha alterada com sucesso." };
  } catch (e) {
    return errorToFormState(e);
  }
}

/** Segundo passo do login para quem tem 2FA. */
export async function verifyMfaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let destination: string;
  try {
    const code = String(formData.get("code") ?? "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code))
      return { status: "error", fieldErrors: { code: ["Digite os 6 números do aplicativo."] } };
    const supabase = await createSupabaseServerClient();
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp?.find((f) => f.status === "verified");
    if (!factor) return { status: "error", message: "Nenhum autenticador cadastrado." };
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (error) return { status: "error", fieldErrors: { code: ["Código inválido ou expirado."] } };
    destination = safeNextPath(formData.get("next"));
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(destination);
}
