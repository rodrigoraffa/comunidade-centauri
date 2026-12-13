import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Hidden, Select } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { getPaymentProvider } from "@/lib/payments";
import { getCurrentActor } from "@/modules/accounts/session";
import { formatBRL, METHOD_LABELS } from "@/modules/affiliations";
import {
  formatDateTime,
  FORMAT_LABELS,
  getOfferingPage,
  KIND_LABELS,
  OFFERING_STATUS_LABELS,
  REGISTRATION_STATUS_LABELS,
} from "@/modules/courses";
import { cancelRegistrationAction, registerAction } from "../actions";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  try {
    return await getOfferingPage(getDb(), await getCurrentActor(), slug);
  } catch (e) {
    if (e instanceof DomainError) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: PageProps<"/cursos/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const page = await load(slug);
  return { title: page.offering.title, description: page.offering.summary };
}

export default async function OfferingPage({ params }: PageProps<"/cursos/[slug]">) {
  const { slug } = await params;
  const actor = await getCurrentActor();
  const page = await load(slug);
  const o = page.offering;
  const reg = page.myRegistration;
  const provider = getPaymentProvider();
  const free = page.price.cents === 0;

  return (
    <article className="mx-auto max-w-3xl space-y-5">
      <header className="space-y-2">
        <Link href="/cursos" className="link text-sm">
          ← Cursos e eventos
        </Link>
        <p className="text-sm text-slate-600">
          {KIND_LABELS[o.kind]} · {FORMAT_LABELS[o.format]}
          {o.status !== "published" ? ` · ${OFFERING_STATUS_LABELS[o.status]}` : ""}
        </p>
        <h1 className="text-2xl font-bold">{o.title}</h1>
        <p className="text-lg text-slate-700">{o.summary}</p>
      </header>

      {o.coverPath ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagem privada servida pela rota do curso
        <img
          src={`/cursos/${o.slug}/capa?v=${encodeURIComponent(o.coverPath)}`}
          alt={`Capa de ${o.title}`}
          className="aspect-video w-full rounded-lg border object-cover"
        />
      ) : null}

      {o.status === "cancelled" ? (
        <p role="status" className="rounded-md border border-red-300 bg-red-50 p-3 text-red-900">
          Esta atividade foi cancelada. {o.cancelReason}
        </p>
      ) : null}

      <section className="card" aria-labelledby="info">
        <h2 id="info" className="sr-only">
          Informações
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="font-medium">Início</dt>
          <dd>{formatDateTime(o.startsAt)}</dd>
          <dt className="font-medium">Término</dt>
          <dd>{formatDateTime(o.endsAt)}</dd>
          {o.location ? (
            <>
              <dt className="font-medium">Local</dt>
              <dd>{o.location}</dd>
            </>
          ) : null}
          {o.workloadHours > 0 ? (
            <>
              <dt className="font-medium">Carga horária</dt>
              <dd>{o.workloadHours} horas</dd>
            </>
          ) : null}
          <dt className="font-medium">Valor</dt>
          <dd>
            {o.priceCents > 0
              ? formatBRL(o.priceCents)
              : o.externalUrl
                ? "Consulte na página de inscrição"
                : "Gratuito"}
            {o.affiliatePriceCents !== null
              ? ` · filiados: ${o.affiliatePriceCents === 0 ? "gratuito" : formatBRL(o.affiliatePriceCents)}`
              : ""}
          </dd>
          {page.seatsLeft !== null ? (
            <>
              <dt className="font-medium">Vagas restantes</dt>
              <dd>{page.seatsLeft}</dd>
            </>
          ) : null}
          {o.registrationClosesAt ? (
            <>
              <dt className="font-medium">Inscrições até</dt>
              <dd>{formatDateTime(o.registrationClosesAt)}</dd>
            </>
          ) : null}
          <dt className="font-medium">Certificado</dt>
          <dd>{o.certificate ? `Sim, com frequência mínima de ${o.minAttendancePct}%` : "Não"}</dd>
        </dl>
      </section>

      {o.description ? (
        <section className="card space-y-2" aria-labelledby="sobre">
          <h2 id="sobre" className="font-semibold">
            Sobre
          </h2>
          <div className="whitespace-pre-line">{o.description}</div>
        </section>
      ) : null}

      {page.sessions.length > 0 ? (
        <section className="card space-y-2" aria-labelledby="programacao">
          <h2 id="programacao" className="font-semibold">
            Programação
          </h2>
          <ol className="list-decimal space-y-1 pl-5">
            {page.sessions.map((s) => (
              <li key={s.id}>
                {s.title} · {formatDateTime(s.startsAt)}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className="card space-y-3" aria-labelledby="inscricao">
        <h2 id="inscricao" className="font-semibold">
          Inscrição
        </h2>
        {reg ? (
          <>
            <p>
              Sua inscrição: <strong>{REGISTRATION_STATUS_LABELS[reg.status]}</strong>
              {reg.priceCents > 0 ? ` · ${formatBRL(reg.priceCents)}` : ""}
              {reg.affiliatePrice ? " (condição de filiado)" : ""}
            </p>
            {page.openPayment ? (
              <Link href={`/filiacao/pagamento/${page.openPayment.id}`} className="btn-primary inline-block">
                Ir para o pagamento
              </Link>
            ) : null}
            {page.certificate && !page.certificate.revokedAt ? (
              <p>
                Certificado emitido:{" "}
                <a href={`/certificados/${page.certificate.code}/pdf`} className="link">
                  baixar PDF
                </a>{" "}
                ·{" "}
                <Link href={`/certificados/${page.certificate.code}`} className="link">
                  página de validação
                </Link>
              </p>
            ) : null}
            {(reg.status === "pending_payment" || reg.priceCents === 0) && o.status === "published" ? (
              <InlineAction
                action={cancelRegistrationAction}
                fields={{ registrationId: reg.id, slug: o.slug }}
                label="Cancelar inscrição"
                variant="danger"
              />
            ) : null}
            {reg.status === "confirmed" && reg.priceCents > 0 ? (
              <p className="text-sm text-slate-600">
                Para cancelar uma inscrição paga e pedir reembolso,{" "}
                <Link href="/suporte/novo?categoria=courses" className="link">
                  abra um chamado
                </Link>
                .
              </p>
            ) : null}
          </>
        ) : o.externalUrl && o.status === "published" ? (
          <div className="space-y-2">
            <p>A inscrição neste curso é feita na página externa do curso.</p>
            <a href={o.externalUrl} target="_blank" rel="noopener noreferrer" className="btn-primary inline-block">
              Inscrever-se na página do curso
              <span className="sr-only"> (abre em nova aba)</span>
            </a>
          </div>
        ) : page.closedReason ? (
          <p>{page.closedReason}</p>
        ) : page.supportersOnly ? (
          <p>
            Inscrição exclusiva para Membros Apoiadores.{" "}
            <Link href="/apoiador" className="link">
              Saiba como apoiar
            </Link>
            .
          </p>
        ) : !actor.userId ? (
          <p>
            <Link href={`/entrar?next=/cursos/${o.slug}`} className="link">
              Entre na sua conta
            </Link>{" "}
            para se inscrever.
          </p>
        ) : (
          <ActionForm action={registerAction} submitLabel={free ? "Confirmar inscrição" : "Inscrever-se e pagar"}>
            <Hidden values={{ offeringId: o.id, slug: o.slug }} />
            <p>
              Valor para você: <strong>{free ? "gratuito" : formatBRL(page.price.cents)}</strong>
              {page.price.affiliate ? " (condição de filiado)" : ""}
            </p>
            {!free && provider ? (
              <>
                <Select
                  name="method"
                  label="Forma de pagamento"
                  options={provider.methods.map((m) => ({ value: m, label: METHOD_LABELS[m] }))}
                />
                {provider.sandbox ? (
                  <p className="text-sm text-amber-900">Ambiente de testes: nenhum valor é cobrado.</p>
                ) : null}
              </>
            ) : null}
            {!free && !provider ? <p>O pagamento ainda não está disponível.</p> : null}
          </ActionForm>
        )}
      </section>
    </article>
  );
}
