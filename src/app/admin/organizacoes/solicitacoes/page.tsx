import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field } from "@/components/form";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import {
  listRequests,
  REQUEST_KIND_LABELS,
  REQUEST_STATUS_LABELS,
  UFS,
  type RequestKind,
  type RequestStatus,
} from "@/modules/organization-requests";
import { createLinkAction } from "./actions";

export const metadata: Metadata = { title: "Solicitações de organizações" };

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function AdminOrganizationRequestsPage({
  searchParams,
}: PageProps<"/admin/organizacoes/solicitacoes">) {
  const actor = await requireAdmin("organization_request.review");
  const params = await searchParams;
  const q = one(params.q).slice(0, 100);
  const kind = one(params.categoria);
  const state = one(params.uf);
  const status = one(params.situacao) || "open";
  const rows = await listRequests(getDb(), actor, {
    q,
    kind: kind as RequestKind,
    state: state as (typeof UFS)[number],
    status: status as RequestStatus | "open",
  });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">Solicitações de organizações</h1>
        <p className="text-sm text-slate-700">
          Organizações entram na rede só por aqui (D-043). Gere o link do formulário, envie ao responsável por WhatsApp
          ou e-mail e analise o que chegar. A aprovação cria a organização e torna o responsável administrador; não dá
          assinatura a ninguém.
        </p>
      </div>

      <form
        method="get"
        action="/admin/organizacoes/solicitacoes"
        role="search"
        className="card flex flex-wrap items-end gap-3"
      >
        <label className="space-y-1 text-sm">
          <span className="block font-medium">Buscar por nome, cidade ou responsável</span>
          <input name="q" type="search" defaultValue={q} maxLength={100} className="input w-64" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block font-medium">Categoria</span>
          <select name="categoria" defaultValue={kind} className="input">
            <option value="">Todas</option>
            {Object.entries(REQUEST_KIND_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="block font-medium">Estado</span>
          <select name="uf" defaultValue={state} className="input">
            <option value="">Todos</option>
            {UFS.map((uf) => (
              <option key={uf} value={uf}>
                {uf}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="block font-medium">Situação</span>
          <select name="situacao" defaultValue={status} className="input">
            <option value="open">Em aberto</option>
            {Object.entries(REQUEST_STATUS_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
            <option value="all">Todas</option>
          </select>
        </label>
        <button type="submit" className="btn-secondary">
          Filtrar
        </button>
      </form>

      <section aria-labelledby="lista" className="space-y-3">
        <h2 id="lista" className="text-lg font-semibold">
          {rows.length} {rows.length === 1 ? "solicitação" : "solicitações"}
        </h2>
        {rows.length === 0 ? (
          <p className="card text-slate-700">Nenhuma solicitação com esses filtros.</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.id} className="card flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Link href={`/admin/organizacoes/solicitacoes/${r.id}`} className="font-semibold hover:underline">
                    {r.orgName}
                  </Link>
                  <p className="text-sm text-slate-700">
                    {r.kind ? REQUEST_KIND_LABELS[r.kind] : "Categoria não informada"} ·{" "}
                    {[r.city, r.state].filter(Boolean).join("/") || "local não informado"} ·{" "}
                    {r.leaderFullName ?? r.contactName ?? "sem contato"}
                  </p>
                </div>
                <div className="text-right text-sm">
                  <p className="font-medium">{REQUEST_STATUS_LABELS[r.status]}</p>
                  <p className="text-slate-600">atualizada em {dateFmt.format(r.updatedAt)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="novo-link" className="card max-w-2xl space-y-3">
        <h2 id="novo-link" className="text-lg font-semibold">
          Gerar link para uma organização nova
        </h2>
        <p className="text-sm text-slate-700">
          Use quando o contato chegou por fora do site (WhatsApp, e-mail, evento). Para um pedido já listado, gere o
          link na página dele.
        </p>
        <ActionForm action={createLinkAction} submitLabel="Gerar link do formulário">
          <Field name="orgName" label="Nome da organização" required maxLength={160} />
          <Field name="contactName" label="Nome do contato" maxLength={120} />
          <Field name="contactEmail" label="E-mail do contato" type="email" maxLength={254} />
        </ActionForm>
      </section>
    </div>
  );
}
