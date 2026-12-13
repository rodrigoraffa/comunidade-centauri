import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createSupabaseServerClient } from "@/adapters/supabase/server";
import { getDb } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { ANONYMOUS, decide, type Action, type Actor, type Resource } from "@/modules/permissions";
import { loadActor } from "./index";

/** Id do usuário da sessão atual (JWT verificado), ou null. Uma vez por requisição. */
export const getSessionUserId = cache(async (): Promise<string | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  return data.claims.sub;
});

/** E-mail da sessão atual (do JWT verificado), ou null. */
export const getSessionEmail = cache(async (): Promise<string | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const email = data?.claims?.email;
  if (error || typeof email !== "string") return null;
  return email;
});

/** Ator da requisição atual (visitante se não houver sessão). */
export const getCurrentActor = cache(async (): Promise<Actor> => {
  const userId = await getSessionUserId();
  if (!userId) return ANONYMOUS;
  return loadActor(getDb(), userId);
});

/** Exige usuário logado e ativo; senão redireciona para o login. */
export async function requireUser(nextPath: string): Promise<Actor & { userId: string }> {
  const actor = await getCurrentActor();
  if (!actor.userId) redirect(`/entrar?next=${encodeURIComponent(nextPath)}`);
  if (actor.status === "blocked") redirect("/conta/bloqueada");
  // D-045: conta de menor sem aprovação do responsável só vê a tela de espera.
  if (actor.status === "pending_guardian") redirect("/conta/aguardando-responsavel");
  return actor as Actor & { userId: string };
}

/** Nível de garantia da sessão (aal1 = senha; aal2 = senha + 2FA). */
export async function getAssuranceLevel() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return { current: data?.currentLevel ?? null, next: data?.nextLevel ?? null };
}

/**
 * Guarda do painel administrativo: exige permissão e, se configurado, 2FA.
 * Use no layout E em cada ação de servidor do painel.
 */
export async function requireAdmin(action: Action = "admin.panel.access", resource?: Resource) {
  const actor = await requireUser("/admin");
  if (!decide(actor, action, resource).allowed) redirect("/acesso-negado");
  if (serverEnv().ADMIN_REQUIRE_MFA) {
    const aal = await getAssuranceLevel();
    if (aal.current !== "aal2") {
      redirect(aal.next === "aal2" ? "/entrar/verificacao?next=/admin" : "/conta/seguranca?motivo=admin");
    }
  }
  return actor;
}
