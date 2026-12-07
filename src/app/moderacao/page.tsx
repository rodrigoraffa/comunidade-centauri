import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import {
  canSeeModerationQueue,
  listQueue,
  recentModerationActions,
  REPORT_REASON_LABELS,
  userModerationHistory,
} from "@/modules/moderation";
import { can } from "@/modules/permissions";
import { resolveReportsAction, sanctionAction } from "./actions";

export const metadata: Metadata = { title: "Moderação" };

const PRIORITY = { urgent: "Urgente", high: "Grave", normal: "Comum" } as const;
const PRIORITY_CLASS = {
  urgent: "bg-red-100 text-red-900",
  high: "bg-amber-100 text-amber-950",
  normal: "bg-slate-100 text-slate-800",
} as const;
const STEP = {
  orientation: "orientação",
  warning: "advertência formal",
  suspension: "suspensão de 7 dias",
  block: "proposta de bloqueio",
} as const;
const KIND: Record<string, string> = {
  hide: "Ocultação",
  unhide: "Conteúdo mantido",
  auto_hide: "Ocultação automática",
  warning: "Advertência",
  suspension: "Suspensão",
  block_proposal: "Proposta de bloqueio",
  block: "Bloqueio",
  unblock: "Desbloqueio",
  remove_member: "Remoção",
};
const TARGET = { post: "Mensagem", topic: "Tópico", organization: "Página de organização" } as const;

const fmt = (d: Date) =>
  d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function ModerationPage() {
  const actor = await requireUser("/moderacao");
  if (!canSeeModerationQueue(actor)) redirect("/acesso-negado");
  const db = getDb();
  const queue = await listQueue(db, actor);
  const isTeam = can(actor, "user.warn");
  const canSuspend = can(actor, "user.suspend");
  const histories = new Map<string, Awaited<ReturnType<typeof userModerationHistory>>>();
  if (isTeam) {
    for (const id of new Set(queue.map((q) => q.authorId).filter((x): x is string => Boolean(x)))) {
      histories.set(id, await userModerationHistory(db, actor, id));
    }
  }
  const recent = isTeam ? await recentModerationActions(db, actor) : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Moderação</h1>
        <p className="text-slate-700">
          Denúncias abertas, das mais urgentes para as mais antigas. Siga a{" "}
          <Link href="/moderacao/politica" className="link">
            política de moderação
          </Link>
          . Quem é parte de um caso não decide sobre ele.
        </p>
      </div>

      {queue.length === 0 ? (
        <p className="card text-slate-700">Nenhuma denúncia aberta.</p>
      ) : (
        <ul className="space-y-4">
          {queue.map((item) => {
            const history = item.authorId ? histories.get(item.authorId) : undefined;
            const late = item.overdue;
            return (
              <li key={`${item.targetType}-${item.targetId}`} className="card space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className={`rounded px-2 py-0.5 font-semibold ${PRIORITY_CLASS[item.priority]}`}>
                    {PRIORITY[item.priority]}
                  </span>
                  <span>{TARGET[item.targetType]}</span>
                  <span className={late ? "font-semibold text-red-800" : "text-slate-600"}>
                    {late ? "Prazo vencido: " : "Prazo: "}
                    {fmt(item.dueAt)}
                  </span>
                  <span className="text-slate-600">
                    · {item.reportCount} {item.reportCount === 1 ? "denúncia" : "denúncias"}
                  </span>
                  {item.hidden ? <span className="text-amber-900">· oculto até a decisão</span> : null}
                </div>
                <p className="text-sm">Motivos: {item.reasons.map((r) => REPORT_REASON_LABELS[r]).join(", ")}</p>
                <blockquote className="whitespace-pre-line break-words border-l-4 border-slate-300 pl-3 text-slate-800">
                  {item.excerpt}
                </blockquote>
                {item.details.length > 0 ? (
                  <ul className="list-inside list-disc text-sm text-slate-700">
                    {item.details.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                ) : null}
                <p className="text-sm text-slate-700">
                  Autor: {item.authorName ?? "desconhecido"}
                  {item.link ? (
                    <>
                      {" "}
                      ·{" "}
                      <Link href={item.link} className="link">
                        ver no contexto
                      </Link>
                    </>
                  ) : null}
                </p>
                {history ? (
                  <p className="text-sm text-slate-700">
                    Histórico válido: {history.counts.hides} ocultações, {history.counts.warnings} advertências,{" "}
                    {history.counts.suspensions} suspensões. Próximo passo sugerido: {STEP[history.suggested]}.
                  </p>
                ) : null}
                {item.conflict ? (
                  <p className="text-sm font-medium text-amber-900">
                    Você é parte neste caso: outra pessoa precisa decidir.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(["keep", "hide"] as const)
                      .filter((d) => d === "keep" || item.targetType !== "organization")
                      .map((decision) => (
                        <InlineAction
                          key={decision}
                          action={resolveReportsAction}
                          fields={{ targetType: item.targetType, targetId: item.targetId, decision }}
                          label={decision === "hide" ? "Ocultar" : "Manter"}
                          variant={decision === "hide" ? "danger" : "secondary"}
                        >
                          <label className="sr-only" htmlFor={`note-${decision}-${item.targetId}`}>
                            Justificativa para {decision === "hide" ? "ocultar" : "manter"}
                          </label>
                          <input
                            id={`note-${decision}-${item.targetId}`}
                            name="note"
                            required
                            minLength={3}
                            maxLength={1000}
                            placeholder={decision === "hide" ? "Motivo (vai para o autor)" : "Justificativa"}
                            className="input w-64 py-1 text-sm"
                          />
                        </InlineAction>
                      ))}
                    {isTeam && item.authorId && item.authorId !== actor.userId ? (
                      <InlineAction
                        action={sanctionAction}
                        fields={{ userId: item.authorId }}
                        label="Aplicar medida ao autor"
                        variant="secondary"
                      >
                        <label className="sr-only" htmlFor={`kind-${item.targetId}`}>
                          Medida
                        </label>
                        <select id={`kind-${item.targetId}`} name="kind" className="input w-auto py-1 text-sm">
                          <option value="warning">Advertência formal</option>
                          {canSuspend ? <option value="suspension">Suspensão de 7 dias</option> : null}
                          <option value="block_proposal">Propor bloqueio</option>
                        </select>
                        <label className="sr-only" htmlFor={`reason-${item.targetId}`}>
                          Motivo da medida
                        </label>
                        <input
                          id={`reason-${item.targetId}`}
                          name="reason"
                          required
                          minLength={3}
                          maxLength={1000}
                          placeholder="Motivo"
                          className="input w-56 py-1 text-sm"
                        />
                      </InlineAction>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {isTeam ? (
        <section className="space-y-2" aria-labelledby="recentes">
          <h2 id="recentes" className="text-lg font-semibold">
            Medidas recentes
          </h2>
          {recent.length === 0 ? (
            <p className="text-sm text-slate-700">Nenhuma medida registrada.</p>
          ) : (
            <ul className="divide-y rounded-xl border border-slate-200 bg-white text-sm">
              {recent.map((a) => (
                <li key={a.id} className="p-3">
                  <strong>{KIND[a.kind] ?? a.kind}</strong> · {a.targetName ?? "—"} · {fmt(a.createdAt)}
                  <p className="text-slate-700">{a.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
