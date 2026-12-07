import type { Metadata } from "next";

export const metadata: Metadata = { title: "Política de privacidade" };

/** Documento provisório: texto definitivo depende de revisão jurídica (DECISIONS.md, pendências). */
export default function Page() {
  return (
    <article className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Política de privacidade</h1>
      <p role="note" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
        Versão provisória (rascunho de 07/12/2026), válida apenas para a fase de testes. O texto definitivo passará por
        revisão jurídica antes da abertura ao público.
      </p>
      <p>
        Texto a ser redigido e aprovado pelo Clube de Astronomia Centauri. Enquanto isso, registramos aqui apenas o que
        a plataforma faz hoje: o cadastro pede nome, e-mail, senha e a declaração de maioridade; o município é opcional.
        O cadastro está aberto apenas para maiores de 18 anos.
      </p>
    </article>
  );
}
