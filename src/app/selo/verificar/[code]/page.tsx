import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { formatDay } from "@/modules/courses";
import { AWARD_STATUS_LABELS, verifyAward } from "@/modules/seal";

export const metadata: Metadata = { title: "Verificação do Selo Centauri", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function SealVerifyPage({ params }: PageProps<"/selo/verificar/[code]">) {
  const { code } = await params;
  const a = await verifyAward(getDb(), code);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold">Verificação do Selo Centauri</h1>
      {!a ? (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-4 text-red-900">
          Nenhum Selo encontrado com este código.
        </p>
      ) : (
        <section
          className={`card space-y-2 ${a.status === "active" ? "border-emerald-300" : "border-red-300"}`}
          aria-labelledby="situacao"
        >
          <h2 id="situacao" className={`font-semibold ${a.status === "active" ? "text-emerald-900" : "text-red-900"}`}>
            {a.status === "active" ? "Selo vigente" : `Selo ${AWARD_STATUS_LABELS[a.status].toLowerCase()}`}
          </h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="font-medium">Escola</dt>
            <dd>
              <Link href={`/o/${a.slug}`} className="link">
                {a.school}
              </Link>
            </dd>
            <dt className="font-medium">Nível</dt>
            <dd>{a.level}</dd>
            <dt className="font-medium">Concedido em</dt>
            <dd>{formatDay(a.awardedAt)}</dd>
            <dt className="font-medium">Válido até</dt>
            <dd>{formatDay(a.validUntil)}</dd>
            <dt className="font-medium">Código</dt>
            <dd className="font-mono">{a.code}</dd>
          </dl>
        </section>
      )}
      <Link href="/selo" className="link">
        Sobre o Selo Centauri
      </Link>
    </div>
  );
}
