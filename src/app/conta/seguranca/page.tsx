import Link from "next/link";
import type { Metadata } from "next";
import { createSupabaseServerClient } from "@/adapters/supabase/server";
import { requireUser } from "@/modules/accounts/session";
import { MfaEnroll } from "./mfa-enroll";

export const metadata: Metadata = { title: "Segurança da conta" };

export default async function SecurityPage({ searchParams }: PageProps<"/conta/seguranca">) {
  await requireUser("/conta/seguranca");
  const { motivo } = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.mfa.listFactors();
  const verified = (data?.totp ?? []).filter((f) => f.status === "verified");

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">Segurança da conta</h1>
      {motivo === "admin" && verified.length === 0 ? (
        <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          Para acessar o painel administrativo é obrigatório ativar a verificação em duas etapas.
        </p>
      ) : null}
      <section className="card space-y-3" aria-labelledby="mfa">
        <h2 id="mfa" className="text-lg font-semibold">
          Verificação em duas etapas
        </h2>
        {verified.length > 0 ? (
          <p className="text-sm text-emerald-900">
            Ativada. Ao entrar, pediremos o código do seu aplicativo autenticador.
            {motivo === "admin" ? (
              <>
                {" "}
                <Link href="/admin" className="link">
                  Ir para o painel
                </Link>
              </>
            ) : null}
          </p>
        ) : (
          <>
            <p className="text-sm text-slate-700">
              Além da senha, pede um código do seu celular ao entrar. Obrigatória para a equipe administrativa.
            </p>
            <MfaEnroll />
          </>
        )}
      </section>
    </div>
  );
}
