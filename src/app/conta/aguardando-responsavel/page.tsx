import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { getMinorAccount } from "@/modules/minors";
import { GuardianLink } from "./guardian-link";

export const metadata: Metadata = { title: "Aguardando seu responsável", robots: { index: false } };

const STATUS_TEXT = {
  pending: "Sua conta está esperando a aprovação do seu responsável.",
  declined: "Seu responsável não aprovou a conta. Se vocês mudarem de ideia, gere um novo link.",
  revoked: "Seu responsável retirou a aprovação, por isso a conta está parada. Se vocês combinarem, gere um novo link.",
  approved: "Sua conta já foi aprovada.",
} as const;

/** D-045: tela única da conta de menor que ainda não tem aprovação do responsável. */
export default async function AwaitingGuardianPage() {
  const actor = await getCurrentActor();
  if (!actor.userId) redirect("/entrar?next=/conta/aguardando-responsavel");
  if (actor.status !== "pending_guardian") redirect("/conta");
  const minor = await getMinorAccount(getDb(), actor.userId);
  if (!minor) redirect("/conta");
  return (
    <div className="card mx-auto max-w-lg space-y-4">
      <h1 className="text-xl font-bold">Falta a aprovação do seu responsável</h1>
      <p>{STATUS_TEXT[minor.consentStatus]}</p>
      <p className="text-sm text-slate-700">
        Gere o link abaixo e mande para <strong>{minor.guardianEmail}</strong>. Seu responsável vai entrar (ou criar uma
        conta) com esse e-mail, ler como cuidamos dos seus dados e aprovar. Assim que ele aprovar, sua conta passa a
        funcionar.
      </p>
      <GuardianLink guardianEmail={minor.guardianEmail} />
    </div>
  );
}
