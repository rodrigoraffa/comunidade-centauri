import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { instagramSubscribeUrl, publishedFaqs, supporterPriceNote } from "@/modules/site";
import { HISTORY_EVENT_LABELS, instagramPlan, mySupporterStatus, signupInstagramHandle } from "@/modules/supporters";
import { cancelSupporterRequestAction, requestSupporterLinkAction } from "./actions";

export const metadata: Metadata = {
  title: "Membro Apoiador",
  description: "Apoie a divulgação científica do Clube de Astronomia Centauri e participe da Comunidade Centauri.",
};

const fmtDate = (d: Date | null | undefined) =>
  d ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" }).format(d) : "";

export default async function SupporterPage() {
  const db = getDb();
  const actor = await getCurrentActor();
  const [plan, status, savedHandle, instagramUrl, priceNote, faqs] = await Promise.all([
    instagramPlan(db),
    mySupporterStatus(db, actor),
    signupInstagramHandle(db, actor),
    instagramSubscribeUrl(db),
    supporterPriceNote(db),
    publishedFaqs(db, "apoiador"),
  ]);
  const req = status?.request;
  const aff = status?.affiliation;

  return (
    <div className="space-y-8">
      <section className="card space-y-3" aria-labelledby="apoiador-titulo">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-700">Comunidade Centauri</p>
        <h1 id="apoiador-titulo" className="text-3xl font-bold">
          Membro Apoiador
        </h1>
        <p className="max-w-2xl text-slate-700">
          A ciência conecta pessoas. Como Membro Apoiador, você participa da Comunidade Centauri e contribui diretamente
          para manter e ampliar as iniciativas de divulgação científica do Clube de Astronomia Centauri.
        </p>
        <p className="max-w-2xl text-sm text-slate-700">
          A assinatura é individual e feita só pelo Instagram do Clube. A Comunidade Centauri não faz cobranças e não
          pede dados de pagamento.
          {priceNote ? <strong className="block pt-1 text-slate-900">{priceNote}</strong> : null}
        </p>
        {plan && plan.benefits.length > 0 ? (
          <div>
            <h2 className="mt-4 font-semibold">O que você recebe</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {plan.benefits.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {status?.active && aff ? (
        <section className="card space-y-2 border-emerald-300" aria-labelledby="situacao">
          <h2 id="situacao" className="text-xl font-semibold">
            Você é Membro Apoiador da Comunidade Centauri
          </h2>
          <p className="text-sm text-slate-700">
            Vinculação confirmada. A equipe confere a assinatura de novo por volta de {fmtDate(aff.reviewDueAt)}.
            Mantenha a assinatura ativa no Instagram para continuar com os benefícios.
          </p>
          <History items={status.history} />
        </section>
      ) : aff?.status === "suspended" ? (
        <section className="card space-y-2" aria-labelledby="situacao">
          <h2 id="situacao" className="text-xl font-semibold">
            Seu acesso de apoiador está suspenso
          </h2>
          {aff.suspensionReason ? <p className="text-sm">Motivo: {aff.suspensionReason}</p> : null}
          <p className="text-sm">
            Se acha que é um engano,{" "}
            <Link href="/suporte/novo" className="link">
              fale com a equipe
            </Link>
            .
          </p>
        </section>
      ) : req?.status === "pending" ? (
        <section className="card space-y-3" aria-labelledby="situacao">
          <h2 id="situacao" className="text-xl font-semibold">
            Pedido em análise
          </h2>
          <p className="text-sm">
            Para confirmar que o @<strong>{req.instagramUsername}</strong> é seu, mande esta mensagem direta (DM) ao
            perfil do Clube no Instagram, a partir dessa conta:
          </p>
          <p className="w-fit rounded bg-brand-50 px-3 py-2 font-mono text-2xl font-bold tracking-widest">
            {req.verificationCode}
          </p>
          <p className="text-sm text-slate-700">
            A equipe confere a assinatura e a mensagem e libera o seu acesso. Você recebe um aviso aqui na plataforma.
          </p>
          {instagramUrl ? (
            <a href={instagramUrl} className="btn-secondary w-fit" target="_blank" rel="noopener noreferrer">
              Abrir o perfil do Clube no Instagram
            </a>
          ) : null}
          <InlineAction action={cancelSupporterRequestAction} fields={{}} label="Cancelar pedido" />
        </section>
      ) : (
        <section className="card space-y-4" aria-labelledby="como">
          <h2 id="como" className="text-xl font-semibold">
            Como se tornar Membro Apoiador
          </h2>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>Assine o Clube pelo recurso de assinaturas do Instagram.</li>
            <li>Crie sua conta gratuita na Comunidade Centauri (ou entre, se já tiver).</li>
            <li>Informe aqui o seu @ do Instagram e mande por DM ao Clube o código que vamos mostrar.</li>
            <li>A equipe confere a assinatura e libera as áreas exclusivas.</li>
          </ol>
          <p className="text-xs text-slate-600">Nunca pedimos sua senha do Instagram nem códigos de acesso.</p>
          {instagramUrl ? (
            <a href={instagramUrl} className="btn-primary w-fit" target="_blank" rel="noopener noreferrer">
              Assinar no Instagram
            </a>
          ) : null}
          {req?.status === "rejected" ? (
            <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm">
              Não conseguimos confirmar o seu último pedido
              {req.reviewNote ? `: ${req.reviewNote}` : "."} Você pode pedir de novo.
            </p>
          ) : null}
          {actor.userId ? (
            <ActionForm action={requestSupporterLinkAction} submitLabel="Pedir vinculação">
              <Field
                name="instagramUsername"
                label="Seu @ do Instagram"
                required
                maxLength={60}
                defaultValue={savedHandle ?? ""}
                hint="O mesmo perfil que assinou o Clube. Ex.: @seunome"
              />
            </ActionForm>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Link href="/apoiador/entrar" className="btn-primary">
                Já assinei: criar minha conta
              </Link>
              <Link href="/entrar?next=/apoiador" className="btn-secondary">
                Já tenho conta
              </Link>
            </div>
          )}
        </section>
      )}

      {!status?.active ? (
        <section className="card space-y-2" aria-labelledby="ja-assino">
          <h2 id="ja-assino" className="text-xl font-semibold">
            Já sou assinante no Instagram
          </h2>
          <p className="text-sm text-slate-700">
            {actor.userId
              ? "Informe acima o @ que assinou o Clube e mande por mensagem direta o código que aparecer. A equipe confere e libera o seu acesso."
              : "Crie sua conta pelo botão “Já assinei: criar minha conta” e informe o @ que assinou o Clube. Se já tem conta, entre e peça a vinculação nesta página."}{" "}
            Ser assinante no Instagram não libera o acesso sozinho: a equipe sempre confere antes.
          </p>
        </section>
      ) : null}

      {faqs.length > 0 ? (
        <section className="space-y-3" aria-labelledby="perguntas">
          <h2 id="perguntas" className="text-xl font-semibold">
            Perguntas frequentes
          </h2>
          <div className="space-y-2">
            {faqs.map((f) => (
              <details key={f.id} className="card">
                <summary className="cursor-pointer font-medium">{f.question}</summary>
                <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{f.answer}</p>
              </details>
            ))}
          </div>
        </section>
      ) : null}

      <p className="text-sm text-slate-700">
        Quer ver o que é gratuito e o que é exclusivo?{" "}
        <Link href="/planos" className="link">
          Compare os planos
        </Link>
        .
      </p>
    </div>
  );
}

function History({ items }: { items: { event: keyof typeof HISTORY_EVENT_LABELS; occurredAt: Date }[] }) {
  if (items.length === 0) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer">Histórico da vinculação</summary>
      <ul className="mt-2 space-y-1">
        {items.map((h) => (
          <li key={`${h.event}-${h.occurredAt.toISOString()}`}>
            {HISTORY_EVENT_LABELS[h.event]} em {fmtDate(h.occurredAt)}
          </li>
        ))}
      </ul>
    </details>
  );
}
