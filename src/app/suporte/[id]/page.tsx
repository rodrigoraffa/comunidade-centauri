import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Checkbox, Field, Hidden, Select } from "@/components/form";
import { Uploader } from "@/components/uploader";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { formatBytes } from "@/lib/format";
import { requireUser } from "@/modules/accounts/session";
import { ForbiddenError } from "@/modules/permissions";
import { ATTACHMENT_ACCEPT, CATEGORY_LABELS, getTicket, STATUS_LABELS, type TicketStatus } from "@/modules/support";
import { confirmAttachmentAction, prepareAttachmentAction, replyTicketAction, updateTicketAction } from "../actions";

export const metadata: Metadata = { title: "Chamado", robots: { index: false } };

const fmt = (d: Date) =>
  d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function TicketPage({ params }: PageProps<"/suporte/[id]">) {
  const { id } = await params;
  const actor = await requireUser(`/suporte/${id}`);
  let page;
  try {
    page = await getTicket(getDb(), actor, id);
  } catch (e) {
    if (e instanceof DomainError || e instanceof ForbiddenError) notFound();
    throw e;
  }
  const { ticket: t } = page;
  const assignee = page.team.find((m) => m.id === t.assignedTo);

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="space-y-4">
        <div>
          <Link href={page.can.manage ? "/admin/suporte" : "/suporte"} className="link text-sm">
            ← Chamados
          </Link>
          <h1 className="mt-1 text-2xl font-bold">
            {page.code} · {t.subject}
          </h1>
          <p className="text-sm text-slate-700">
            {CATEGORY_LABELS[t.category]} · aberto por {page.ownerName} em {fmt(t.createdAt)} · situação:{" "}
            <strong>{STATUS_LABELS[t.status]}</strong>
          </p>
        </div>

        {t.resolution && (t.status === "resolved" || t.status === "closed") ? (
          <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm">
            <strong>Resolução:</strong> {t.resolution}
          </p>
        ) : null}

        <ol className="space-y-3" aria-label="Histórico">
          {page.messages.map(({ message: m, authorName }) => (
            <li
              key={m.id}
              className={`card space-y-1 ${m.internal ? "border-amber-300 bg-amber-50" : m.authorId === t.ownerId ? "" : "border-brand-200 bg-brand-50"}`}
            >
              <p className="text-sm text-slate-700">
                <strong>{authorName ?? "—"}</strong>
                {m.authorId !== t.ownerId ? " (equipe Centauri)" : ""} · {fmt(m.createdAt)}
                {m.internal ? " · nota interna" : ""}
              </p>
              <p className="whitespace-pre-wrap">{m.body}</p>
            </li>
          ))}
        </ol>

        {page.can.reply ? (
          <section className="card" aria-labelledby="responder">
            <h2 id="responder" className="mb-2 font-semibold">
              Responder
            </h2>
            <ActionForm action={replyTicketAction} submitLabel="Enviar mensagem">
              <Hidden values={{ ticketId: t.id }} />
              <Field name="body" label="Mensagem" type="textarea" required maxLength={8000} />
              {page.can.manage ? <Checkbox name="internal">Nota interna (só a equipe vê)</Checkbox> : null}
            </ActionForm>
          </section>
        ) : (
          <p className="text-sm text-slate-700">
            Chamado encerrado.{" "}
            <Link href="/suporte/novo" className="link">
              Abrir outro
            </Link>
          </p>
        )}
      </div>

      <aside className="space-y-4">
        <section className="card space-y-2" aria-labelledby="anexos">
          <h2 id="anexos" className="font-semibold">
            Anexos
          </h2>
          {page.attachments.length === 0 ? (
            <p className="text-sm text-slate-700">Nenhum anexo.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {page.attachments.map((a) => (
                <li key={a.id}>
                  <a href={`/suporte/anexo/${a.id}`} className="link">
                    {a.originalName}
                  </a>{" "}
                  <span className="text-slate-600">({formatBytes(a.sizeBytes)})</span>
                </li>
              ))}
            </ul>
          )}
          {page.can.reply && page.can.attach ? (
            <Uploader
              label="Anexar arquivo"
              accept={ATTACHMENT_ACCEPT}
              hint="PDF ou imagem (PNG, JPG, WebP), até 10 MB."
              prepare={prepareAttachmentAction.bind(null, t.id)}
              confirm={confirmAttachmentAction.bind(null, t.id)}
            />
          ) : null}
        </section>

        {page.can.manage ? (
          <section className="card space-y-2" aria-labelledby="atendimento">
            <h2 id="atendimento" className="font-semibold">
              Atendimento
            </h2>
            <p className="text-sm">Responsável: {assignee?.name ?? "ninguém"}</p>
            <ActionForm action={updateTicketAction} submitLabel="Atualizar chamado">
              <Hidden values={{ ticketId: t.id }} />
              <Select
                name="status"
                label="Situação"
                defaultValue={t.status}
                options={(Object.keys(STATUS_LABELS) as TicketStatus[]).map((s) => ({
                  value: s,
                  label: STATUS_LABELS[s],
                }))}
              />
              <Select
                name="assignedTo"
                label="Responsável"
                defaultValue={t.assignedTo ?? ""}
                options={[{ value: "", label: "Ninguém" }, ...page.team.map((m) => ({ value: m.id, label: m.name }))]}
              />
              <Field
                name="resolution"
                label="Registro da resolução"
                type="textarea"
                maxLength={4000}
                defaultValue={t.resolution ?? ""}
                hint="Obrigatório para resolver ou encerrar. Quem abriu o chamado vê este texto."
              />
            </ActionForm>
          </section>
        ) : null}
      </aside>
    </div>
  );
}
