import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Field, Hidden } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { formatBytes } from "@/lib/format";
import { requireAdmin } from "@/modules/accounts/session";
import {
  getRequestForAdmin,
  REQUEST_EVENT_LABELS,
  REQUEST_KIND_LABELS,
  REQUEST_STATUS_LABELS,
} from "@/modules/organization-requests";
import {
  approveAction,
  createLinkAction,
  rejectAction,
  requestChangesAction,
  saveNotesAction,
  startReviewAction,
} from "../actions";

export const metadata: Metadata = { title: "Solicitação de organização" };

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});
const fmt = (d: Date | null) => (d ? dateTime.format(d) : "—");

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-600">{label}</dt>
      <dd className="whitespace-pre-line">{children || "—"}</dd>
    </div>
  );
}

export default async function AdminOrganizationRequestPage({
  params,
}: PageProps<"/admin/organizacoes/solicitacoes/[id]">) {
  const actor = await requireAdmin("organization_request.review");
  const { id } = await params;
  const data = await getRequestForAdmin(getDb(), actor, id);
  if (!data) notFound();
  const r = data.request;
  const canLink = r.status === "awaiting_form" || r.status === "changes_requested";
  const canDecide = r.status === "received" || r.status === "in_review";
  const isOpen = r.status !== "approved" && r.status !== "rejected";

  return (
    <div className="space-y-6">
      <p>
        <Link href="/admin/organizacoes/solicitacoes" className="link text-sm">
          ← Todas as solicitações
        </Link>
      </p>
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">{r.orgName}</h1>
        <p className="text-slate-700">
          <strong>{REQUEST_STATUS_LABELS[r.status]}</strong>
          {r.kind ? ` · ${REQUEST_KIND_LABELS[r.kind]}` : ""} · criada em {fmt(r.createdAt)}
          {r.submittedAt ? ` · formulário enviado em ${fmt(r.submittedAt)}` : ""}
        </p>
        {r.status === "approved" && data.organizationSlug ? (
          <p>
            Organização criada:{" "}
            <Link href={`/o/${data.organizationSlug}`} className="link">
              /o/{data.organizationSlug}
            </Link>{" "}
            (aprovada por {data.reviewerName ?? "—"} em {fmt(r.reviewedAt)})
          </p>
        ) : null}
        {r.status === "rejected" ? (
          <p>
            Recusada por {data.reviewerName ?? "—"} em {fmt(r.reviewedAt)}
            {r.decisionNote ? `. Motivo: ${r.decisionNote}` : ""}
          </p>
        ) : null}
      </header>

      {r.contactName || r.contactEmail || r.contactMessage ? (
        <section className="card space-y-3" aria-labelledby="contato">
          <h2 id="contato" className="text-lg font-semibold">
            Pedido de contato
          </h2>
          <dl className="grid gap-3 sm:grid-cols-2">
            <Item label="Nome">{r.contactName}</Item>
            <Item label="E-mail">{r.contactEmail}</Item>
            <Item label="Cidade/UF">{[r.city, r.state].filter(Boolean).join("/")}</Item>
            <Item label="Mensagem">{r.contactMessage}</Item>
          </dl>
        </section>
      ) : null}

      {r.submittedAt ? (
        <>
          <section className="card space-y-3" aria-labelledby="identificacao">
            <h2 id="identificacao" className="text-lg font-semibold">
              Identificação
            </h2>
            {r.logoPath ? (
              // eslint-disable-next-line @next/next/no-img-element -- logo privado servido pela rota da solicitação
              <img
                src={`/cadastrar-organizacao/solicitacao/${r.id}/logo?v=${encodeURIComponent(r.logoPath)}`}
                alt={`Logo de ${r.orgName}`}
                className="h-20 w-20 rounded-lg border object-contain"
              />
            ) : null}
            <dl className="grid gap-3 sm:grid-cols-2">
              <Item label="Nome">{r.orgName}</Item>
              <Item label="Categoria">{r.kind ? REQUEST_KIND_LABELS[r.kind] : null}</Item>
              <Item label="Instituição vinculada">{r.linkedInstitution}</Item>
              <Item label="Cidade/UF">{[r.city, r.state].filter(Boolean).join("/")}</Item>
              <Item label="Data de fundação">
                {r.foundedOn ? new Date(`${r.foundedOn}T12:00:00Z`).toLocaleDateString("pt-BR") : null}
              </Item>
              <Item label="Site">{r.website}</Item>
              <Item label="Redes sociais">{r.socialLinks}</Item>
            </dl>
          </section>
          <section className="card space-y-3" aria-labelledby="responsavel">
            <h2 id="responsavel" className="text-lg font-semibold">
              Responsável
            </h2>
            <dl className="grid gap-3 sm:grid-cols-2">
              <Item label="Nome completo">{r.leaderFullName}</Item>
              <Item label="E-mail informado">{r.leaderEmail}</Item>
              <Item label="Telefone">{r.leaderPhone}</Item>
              <Item label="Cargo ou função">{r.leaderRole}</Item>
              <Item label="Vínculo">{r.leaderRelationship}</Item>
              <Item label="Conta na plataforma">
                {data.leaderAccountName
                  ? `${data.leaderAccountName} (${data.leaderAccountEmail ?? "sem e-mail"})`
                  : null}
              </Item>
            </dl>
          </section>
          <section className="card space-y-3" aria-labelledby="atividades">
            <h2 id="atividades" className="text-lg font-semibold">
              Atividades
            </h2>
            <dl className="grid gap-3 sm:grid-cols-2">
              <Item label="Áreas">{r.scienceAreas.join(", ")}</Item>
              <Item label="Integrantes (aprox.)">{r.approxMembers ? String(r.approxMembers) : null}</Item>
              <Item label="Descrição">{r.description}</Item>
              <Item label="Projetos">{r.projects}</Item>
              <Item label="Olimpíadas e competições">{r.competitions}</Item>
            </dl>
            {data.files.length > 0 ? (
              <div className="space-y-1">
                <h3 className="font-medium">Arquivos</h3>
                <ul className="list-disc pl-5 text-sm">
                  {data.files.map((f) => (
                    <li key={f.id}>
                      <a href={`/admin/organizacoes/solicitacoes/arquivo/${f.id}`} className="link">
                        {f.originalName}
                      </a>{" "}
                      ({formatBytes(f.sizeBytes)})
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        </>
      ) : (
        <p className="card text-slate-700">O formulário ainda não foi preenchido.</p>
      )}

      {isOpen ? (
        <section className="card space-y-4" aria-labelledby="analise">
          <h2 id="analise" className="text-lg font-semibold">
            Análise
          </h2>
          {canLink ? (
            <div className="space-y-2">
              <p className="text-sm text-slate-700">
                Gere o link e envie ao responsável. Gerar de novo invalida o link anterior.
              </p>
              <InlineAction action={createLinkAction} fields={{ requestId: r.id }} label="Gerar link do formulário" />
            </div>
          ) : null}
          {r.status === "received" ? (
            <InlineAction action={startReviewAction} fields={{ requestId: r.id }} label="Iniciar análise" />
          ) : null}
          {canDecide ? (
            <>
              <ActionForm action={approveAction} submitLabel="Aprovar e criar a organização">
                <Hidden values={{ requestId: r.id }} />
                <Field name="note" label="Observação da aprovação (opcional)" maxLength={1000} />
              </ActionForm>
              <ActionForm action={requestChangesAction} submitLabel="Pedir ajustes">
                <Hidden values={{ requestId: r.id }} />
                <Field
                  name="message"
                  label="O que precisa ser ajustado"
                  type="textarea"
                  required
                  maxLength={1000}
                  hint="O responsável vê esta mensagem e corrige pelo mesmo link."
                />
              </ActionForm>
            </>
          ) : null}
          <ActionForm action={rejectAction} submitLabel="Recusar solicitação">
            <Hidden values={{ requestId: r.id }} />
            <Field name="note" label="Motivo da recusa" maxLength={1000} hint="O responsável vê este motivo." />
          </ActionForm>
        </section>
      ) : null}

      <section className="card space-y-3" aria-labelledby="observacoes">
        <h2 id="observacoes" className="text-lg font-semibold">
          Observações internas
        </h2>
        <ActionForm action={saveNotesAction} submitLabel="Salvar observações">
          <Hidden values={{ requestId: r.id }} />
          <Field
            name="notes"
            label="Observações (só a administração vê)"
            type="textarea"
            maxLength={4000}
            defaultValue={r.adminNotes ?? ""}
          />
        </ActionForm>
      </section>

      <section className="space-y-2" aria-labelledby="historico">
        <h2 id="historico" className="text-lg font-semibold">
          Histórico
        </h2>
        <ol className="space-y-1 text-sm">
          {data.history.map((h) => (
            <li key={h.id}>
              {fmt(h.occurredAt)} · {REQUEST_EVENT_LABELS[h.event]}
              {h.actorName ? ` por ${h.actorName}` : ""}
              {h.note && h.event !== "note" ? ` · ${h.note}` : ""}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
