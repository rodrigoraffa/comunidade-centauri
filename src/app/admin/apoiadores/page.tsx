import type { Metadata } from "next";
import Link from "next/link";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { AFFILIATION_STATUS_LABELS } from "@/modules/affiliations";
import {
  instagramPlan,
  listPendingSupporterRequests,
  listRejectedSupporterRequests,
  listSupporters,
  supporterCounts,
  type SupporterFilter,
} from "@/modules/supporters";
import {
  approveSupporterAction,
  reactivateSupporterAction,
  rejectSupporterAction,
  renewSupporterAction,
  suspendSupporterAction,
} from "./actions";

export const metadata: Metadata = { title: "Membros Apoiadores" };

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });
const fmt = (d: Date | null) => (d ? dateFmt.format(d) : "—");

type Filter = SupporterFilter | "rejected";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "active", label: "Aprovados" },
  { value: "review", label: "A revisar" },
  { value: "suspended", label: "Suspensos" },
  { value: "expired", label: "Expirados" },
  { value: "rejected", label: "Recusados" },
];

export default async function AdminSupportersPage({ searchParams }: PageProps<"/admin/apoiadores">) {
  const actor = await requireAdmin("supporters.manage");
  const db = getDb();
  const params = await searchParams;
  const filter = FILTERS.some((f) => f.value === params.filtro) ? (params.filtro as Filter) : "active";
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const qs = (f: Filter) => `/admin/apoiadores?filtro=${f}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const [counts, pending, supporters, rejected, plan] = await Promise.all([
    supporterCounts(db, actor),
    listPendingSupporterRequests(db, actor, q),
    filter === "rejected" ? Promise.resolve([]) : listSupporters(db, actor, filter, new Date(), q),
    filter === "rejected" ? listRejectedSupporterRequests(db, actor, q) : Promise.resolve([]),
    instagramPlan(db),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Membros Apoiadores</h1>
      <p className="text-sm text-slate-700">
        Confira no app do Instagram se o @ é assinante e se o código chegou por mensagem direta antes de aprovar. Cada
        aprovação vale 1 mês até a revisão, com 7 dias de tolerância.
      </p>
      {!plan ? (
        <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm">
          Ainda não há plano do Instagram aprovado. Cadastre em{" "}
          <Link href="/admin/planos" className="link">
            Planos
          </Link>{" "}
          um plano individual, vendido pela assinatura do Instagram, com a área do Membro Apoiador e valor 0,00, e
          aprove. Sem ele não é possível aprovar pedidos.
        </p>
      ) : null}

      <form method="get" action="/admin/apoiadores" role="search" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="filtro" value={filter} />
        <label className="space-y-1 text-sm">
          <span className="block font-medium">Buscar por nome, e-mail ou @</span>
          <input name="q" type="search" defaultValue={q} maxLength={100} className="input w-72" />
        </label>
        <button type="submit" className="btn-secondary">
          Buscar
        </button>
        {q ? (
          <Link href={`/admin/apoiadores?filtro=${filter}`} className="link text-sm">
            Limpar busca
          </Link>
        ) : null}
      </form>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Pedidos em análise", counts.pending],
          ["Apoiadores ativos", counts.active],
          ["A revisar (7 dias)", counts.review],
          ["Suspensos", counts.suspended],
        ].map(([label, n]) => (
          <div key={label} className="card">
            <dt className="text-xs text-slate-600">{label}</dt>
            <dd className="text-2xl font-bold">{n}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="pedidos" className="space-y-3">
        <h2 id="pedidos" className="text-xl font-semibold">
          Pendentes
        </h2>
        {pending.length === 0 ? <p className="text-sm text-slate-600">Nenhum pedido no momento.</p> : null}
        <ul className="space-y-3">
          {pending.map((r) => (
            <li key={r.id} className="card space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="font-semibold">@{r.instagramUsername}</p>
                  <p className="text-sm text-slate-600">
                    {r.displayName} · {r.email}
                  </p>
                </div>
                <p className="text-sm">
                  Código: <span className="font-mono font-bold">{r.verificationCode}</span> · pedido em{" "}
                  {fmt(r.requestedAt)}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <InlineAction
                  action={approveSupporterAction}
                  fields={{ requestId: r.id }}
                  label="Aprovar"
                  variant="primary"
                />
                <InlineAction
                  action={rejectSupporterAction}
                  fields={{ requestId: r.id }}
                  label="Recusar"
                  variant="danger"
                >
                  <label className="sr-only" htmlFor={`note-${r.id}`}>
                    Motivo da recusa de @{r.instagramUsername}
                  </label>
                  <input
                    id={`note-${r.id}`}
                    name="note"
                    required
                    maxLength={500}
                    placeholder="Motivo (a pessoa vê)"
                    className="input w-56 py-1 text-sm"
                  />
                </InlineAction>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="apoiadores" className="space-y-3">
        <h2 id="apoiadores" className="text-xl font-semibold">
          Apoiadores
        </h2>
        <nav aria-label="Situação" className="flex flex-wrap gap-2 text-sm">
          {FILTERS.map((f) => (
            <Link
              key={f.value}
              href={qs(f.value)}
              aria-current={f.value === filter ? "page" : undefined}
              className={f.value === filter ? "rounded bg-brand-700 px-3 py-1 text-white" : "rounded border px-3 py-1"}
            >
              {f.label}
            </Link>
          ))}
        </nav>
        {filter === "rejected" ? (
          rejected.length === 0 ? (
            <p className="text-sm text-slate-600">Nenhum pedido recusado.</p>
          ) : (
            <ul className="space-y-3">
              {rejected.map((r) => (
                <li key={r.id} className="card space-y-1">
                  <p className="font-semibold">
                    @{r.instagramUsername}{" "}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-normal">Recusado</span>
                  </p>
                  <p className="text-sm text-slate-600">
                    {r.displayName} · {r.email}
                  </p>
                  <p className="text-xs text-slate-600">
                    Pedido em {fmt(r.requestedAt)} · recusado em {fmt(r.reviewedAt)}
                    {r.reviewerName ? ` por ${r.reviewerName}` : ""}
                  </p>
                  {r.reviewNote ? <p className="text-sm">Motivo: {r.reviewNote}</p> : null}
                </li>
              ))}
            </ul>
          )
        ) : supporters.length === 0 ? (
          <p className="text-sm text-slate-600">Ninguém nesta situação.</p>
        ) : null}
        <ul className="space-y-3">
          {supporters.map((s) => (
            <li key={s.affiliationId} className="card space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {s.instagramUsername ? `@${s.instagramUsername}` : "@ não informado"}{" "}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-normal">
                      {s.status === "expired" ? "Expirado" : AFFILIATION_STATUS_LABELS[s.status]}
                    </span>
                  </p>
                  <p className="text-sm text-slate-600">
                    {s.displayName} · {s.email}
                  </p>
                </div>
                <p className="text-xs text-slate-600">
                  Desde {fmt(s.startsAt)} · última verificação {fmt(s.validatedAt)}
                  {s.approverName ? ` por ${s.approverName}` : ""} · revisão {fmt(s.reviewDueAt)} · válido até{" "}
                  {fmt(s.endsAt)}
                </p>
              </div>
              {s.status === "suspended" && s.suspensionReason ? (
                <p className="text-sm">Motivo da suspensão: {s.suspensionReason}</p>
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                {s.status === "active" || s.status === "expired" ? (
                  <InlineAction
                    action={renewSupporterAction}
                    fields={{ affiliationId: s.affiliationId }}
                    label="Conferi: renovar"
                  />
                ) : null}
                {s.status === "active" ? (
                  <InlineAction
                    action={suspendSupporterAction}
                    fields={{ affiliationId: s.affiliationId }}
                    label="Suspender"
                    variant="danger"
                  >
                    <label className="sr-only" htmlFor={`reason-${s.affiliationId}`}>
                      Motivo da suspensão
                    </label>
                    <input
                      id={`reason-${s.affiliationId}`}
                      name="reason"
                      required
                      maxLength={500}
                      placeholder="Motivo"
                      className="input w-44 py-1 text-sm"
                    />
                  </InlineAction>
                ) : null}
                {s.status === "suspended" ? (
                  <InlineAction
                    action={reactivateSupporterAction}
                    fields={{ affiliationId: s.affiliationId }}
                    label="Reativar"
                  />
                ) : null}
                <Link href={`/admin/apoiadores/${s.affiliationId}`} className="link text-sm">
                  Histórico
                </Link>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
