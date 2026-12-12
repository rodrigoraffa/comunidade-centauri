import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { claimFormLink } from "@/modules/organization-requests";

export const metadata: Metadata = { title: "Formulário de cadastro da organização", robots: { index: false } };

/** Link enviado pelo Clube: liga a solicitação à conta e leva à missão de cadastro (D-043, D-044). */
export default async function OrganizationFormLinkPage(props: PageProps<"/cadastrar-organizacao/formulario/[token]">) {
  const { token } = await props.params;
  const actor = await requireUser(`/cadastrar-organizacao/formulario/${token}`);
  const result = await claimFormLink(getDb(), actor, token);
  if (result.state === "ok") redirect(`/cadastrar-organizacao/solicitacao/${result.requestId}`);
  const message =
    result.state === "invalid"
      ? "Este link é inválido ou venceu. Peça um novo ao Clube Centauri."
      : "Este formulário já foi preenchido por outra conta. Se for você, entre com a conta usada no envio.";
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Formulário de cadastro</h1>
      <p className="card" role="status">
        {message}
      </p>
      <p>
        <Link href="/organizacoes/minhas" className="link">
          Ver minhas organizações e solicitações
        </Link>
      </p>
    </div>
  );
}
