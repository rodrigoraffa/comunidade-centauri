import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { myCertificates } from "@/modules/planetary-defense";
import { Panel, SectionTitle } from "../_components/ui";

export const metadata: Metadata = { title: "Meus certificados" };
export const dynamic = "force-dynamic";

export default async function MyCertificatesPage() {
  const actor = await requireUser("/defesa-planetaria/certificados");
  const certs = await myCertificates(getDb(), actor.userId);
  return (
    <div className="space-y-8">
      <SectionTitle level={1} id="t" eyebrow="Reconhecimento" title="Meus certificados" icon="award">
        <p>
          Certificados de participação nas campanhas, emitidos depois que a coordenação valida a participação ativa.
          Cada um tem um código que qualquer pessoa pode conferir.
        </p>
      </SectionTitle>
      {certs.length === 0 ? (
        <Panel className="text-brand-100">
          Você ainda não tem certificados. Eles aparecem aqui quando a coordenação valida sua participação numa
          campanha.
        </Panel>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {certs.map((c) => (
            <li key={c.code}>
              <Panel className="flex h-full flex-col gap-2">
                <p className="font-semibold text-white">{c.campaignTitle}</p>
                <p className="text-sm text-brand-100">{c.periodLabel}</p>
                <p className="text-xs text-brand-200">
                  Emitido em {c.issuedAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} · código{" "}
                  <span className="font-mono">{c.code}</span>
                </p>
                <div className="mt-auto flex flex-wrap gap-3 pt-2">
                  <a
                    href={`/defesa-planetaria/certificados/${c.code}/pdf`}
                    className="inline-flex items-center gap-1.5 rounded-md bg-star-400 px-3 py-1.5 text-sm font-semibold text-brand-900 hover:bg-star-500"
                  >
                    <Icon name="download" className="h-4 w-4" /> Baixar PDF
                  </a>
                  <Link href={`/certificados/${c.code}`} className="text-sm text-star-400 underline underline-offset-2">
                    Página de validação
                  </Link>
                </div>
              </Panel>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
