import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { formatDay, KIND_LABELS, verifyCertificate } from "@/modules/courses";
import { verifyCampaignCertificate } from "@/modules/planetary-defense";

export const metadata: Metadata = { title: "Validação de certificado", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Página pública de validação (Documento Mestre 5.9). Mostra só o que está impresso. */
export default async function CertificatePage({ params }: PageProps<"/certificados/[code]">) {
  const { code } = await params;
  const db = getDb();
  const c = await verifyCertificate(db, code);
  // D-046: certificados de participação da Defesa Planetária usam o mesmo formato de código.
  const pd = c ? null : await verifyCampaignCertificate(db, code);
  if (pd) return <CampaignCertificate c={pd} />;
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold">Validação de certificado</h1>
      {!c ? (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-4 text-red-900">
          Nenhum certificado encontrado com este código. Confira se digitou corretamente.
        </p>
      ) : c.revokedAt ? (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-4 text-red-900">
          Este certificado ({c.code}) foi <strong>cancelado</strong> em {formatDay(c.revokedAt)} e não é mais válido.
        </p>
      ) : (
        <section className="card space-y-3 border-emerald-300" aria-labelledby="valido">
          <h2 id="valido" className="font-semibold text-emerald-900">
            Certificado válido
          </h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="font-medium">Código</dt>
            <dd className="font-mono">{c.code}</dd>
            <dt className="font-medium">Nome</dt>
            <dd>{c.holderName}</dd>
            <dt className="font-medium">{KIND_LABELS[c.offeringKind]}</dt>
            <dd>{c.offeringTitle}</dd>
            <dt className="font-medium">Período</dt>
            <dd>
              {formatDay(c.startsAt)}
              {formatDay(c.startsAt) !== formatDay(c.endsAt) ? ` a ${formatDay(c.endsAt)}` : ""}
            </dd>
            {c.workloadHours > 0 ? (
              <>
                <dt className="font-medium">Carga horária</dt>
                <dd>{c.workloadHours} horas</dd>
              </>
            ) : null}
            <dt className="font-medium">Emitido em</dt>
            <dd>{formatDay(c.issuedAt)}</dd>
          </dl>
        </section>
      )}
      <Link href="/certificados" className="link">
        Validar outro código
      </Link>
    </div>
  );
}

function CampaignCertificate({ c }: { c: NonNullable<Awaited<ReturnType<typeof verifyCampaignCertificate>>> }) {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold">Validação de certificado</h1>
      {c.revokedAt ? (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 p-4 text-red-900">
          Este certificado ({c.code}) foi <strong>cancelado</strong> em {formatDay(c.revokedAt)} e não é mais válido.
        </p>
      ) : (
        <section className="card space-y-3 border-emerald-300" aria-labelledby="valido">
          <h2 id="valido" className="font-semibold text-emerald-900">
            Certificado válido · Defesa Planetária
          </h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="font-medium">Código</dt>
            <dd className="font-mono">{c.code}</dd>
            <dt className="font-medium">Nome</dt>
            <dd>{c.holderName}</dd>
            <dt className="font-medium">Campanha</dt>
            <dd>{c.campaignTitle}</dd>
            <dt className="font-medium">Período</dt>
            <dd>{c.periodLabel}</dd>
            {c.partnerLine ? (
              <>
                <dt className="font-medium">Parceria</dt>
                <dd>{c.partnerLine}</dd>
              </>
            ) : null}
            <dt className="font-medium">Emitido em</dt>
            <dd>{formatDay(c.issuedAt)}</dd>
          </dl>
          <p className="text-sm text-slate-700">
            Certificado de participação em atividade de ciência cidadã da Comunidade Centauri. Não é certificação da
            NASA nem da IASC.
          </p>
        </section>
      )}
      <Link href="/certificados" className="link">
        Validar outro código
      </Link>
    </div>
  );
}
