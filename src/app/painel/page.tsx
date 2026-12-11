import type { Metadata } from "next";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { SupporterLock } from "@/components/supporter-lock";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { can } from "@/modules/permissions";
import { mySupporterStatus } from "@/modules/supporters";

export const metadata: Metadata = { title: "Painel do Membro Apoiador" };

const fmtDate = (d: Date | null | undefined) =>
  d ? d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long" }) : "—";

/** Atalhos para as áreas exclusivas; cada página confere a permissão de novo no servidor. */
const AREAS: { title: string; text: string; href: string; icon: IconName }[] = [
  {
    title: "Fóruns exclusivos",
    text: "Conversas e projetos só entre Membros Apoiadores, com a equipe do Clube.",
    href: "/forum",
    icon: "message",
  },
  {
    title: "Centauri Makers",
    text: "Passo a passo, lista de materiais e arquivos dos projetos práticos.",
    href: "/makers",
    icon: "wrench",
  },
  {
    title: "Biblioteca completa",
    text: "Materiais exclusivos para baixar, além dos abertos a todos.",
    href: "/biblioteca?acesso=affiliates",
    icon: "book",
  },
  {
    title: "Calendário completo",
    text: "Todos os meses do ano e os eventos da comunidade.",
    href: "/calendario",
    icon: "calendar",
  },
  {
    title: "Cursos e eventos",
    text: "Inscrições exclusivas para Membros Apoiadores quando indicadas.",
    href: "/cursos",
    icon: "cap",
  },
  {
    title: "Carteirinha",
    text: "Sua carteirinha virtual com o selo de Membro Apoiador.",
    href: "/conta/carteirinha",
    icon: "award",
  },
];

export default async function MemberPanelPage() {
  const actor = await requireUser("/painel");
  const full = can(actor, "supporter.area.view");
  const status = await mySupporterStatus(getDb(), actor);
  const aff = status?.affiliation ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Painel do Membro Apoiador</h1>
        <p className="text-slate-700">Conectado com o cosmos: tudo o que a sua assinatura libera, num só lugar.</p>
      </div>

      {full ? (
        <>
          {status?.active && aff ? (
            <section aria-labelledby="situacao" className="card space-y-1">
              <h2 id="situacao" className="font-semibold">
                Sua assinatura
              </h2>
              <p className="text-sm text-slate-700">
                Membro Apoiador ativo. A equipe confere a assinatura do Instagram de novo por volta de{" "}
                <strong>{fmtDate(aff.reviewDueAt)}</strong>; o acesso vale até <strong>{fmtDate(aff.endsAt)}</strong>.
              </p>
              <p className="text-sm">
                <Link href="/apoiador" className="link">
                  Ver situação e histórico
                </Link>
              </p>
            </section>
          ) : (
            <p role="note" className="card text-sm text-slate-700">
              Você vê esta área pela administração Centauri.
            </p>
          )}
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {AREAS.map((a) => (
              <li key={a.href} className="card lift relative">
                <span className="icon-tile text-star-500">
                  <Icon name={a.icon} />
                </span>
                <h2 className="mt-4 font-semibold text-brand-800">
                  <Link href={a.href} className="after:absolute after:inset-0">
                    {a.title}
                  </Link>
                </h2>
                <p className="mt-1 text-sm text-slate-700">{a.text}</p>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <SupporterLock loggedIn>
          {aff?.status === "suspended"
            ? "Sua vinculação de Membro Apoiador está suspensa. Veja os detalhes na página do apoiador."
            : status?.request?.status === "pending"
              ? "Seu pedido de vinculação está em análise. Assim que a equipe confirmar a assinatura, este painel é liberado."
              : "O painel reúne fóruns exclusivos, Makers, a Biblioteca completa, o calendário do ano inteiro e mais. Ele é liberado depois que a equipe confirma a sua assinatura do Instagram."}
        </SupporterLock>
      )}
    </div>
  );
}
