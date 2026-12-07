import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Hidden } from "@/components/form";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { getInvitation, ROLE_LABELS } from "@/modules/organizations";
import { acceptInvitationAction } from "@/app/o/actions";

export const metadata: Metadata = { title: "Convite", robots: { index: false } };

export default async function InvitationPage({ params }: PageProps<"/convites/[token]">) {
  const { token } = await params;
  const inv = await getInvitation(getDb(), token);
  const actor = await getCurrentActor();
  if (!inv || !inv.valid) {
    return (
      <div className="card mx-auto max-w-lg space-y-2">
        <h1 className="text-xl font-bold">Convite indisponível</h1>
        <p>Este convite não existe, já foi usado, foi cancelado ou expirou. Peça um novo convite a quem enviou.</p>
      </div>
    );
  }
  return (
    <div className="card mx-auto max-w-lg space-y-4">
      <h1 className="text-xl font-bold">Convite para {inv.orgName}</h1>
      <p>
        Você foi convidado para participar como <strong>{ROLE_LABELS[inv.role]}</strong>. O convite vale até{" "}
        {inv.expiresAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.
      </p>
      {actor.userId ? (
        <ActionForm action={acceptInvitationAction} submitLabel="Aceitar convite">
          <Hidden values={{ token }} />
          <p className="text-sm text-slate-700">Só funciona se você entrou com o mesmo e-mail que recebeu o convite.</p>
        </ActionForm>
      ) : (
        <p>
          <Link href={`/entrar?next=${encodeURIComponent(`/convites/${token}`)}`} className="btn-primary">
            Entrar para aceitar
          </Link>{" "}
          <Link href="/cadastrar" className="link ml-2">
            Criar conta
          </Link>
        </p>
      )}
    </div>
  );
}
