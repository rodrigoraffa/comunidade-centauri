import type { Metadata } from "next";
import Link from "next/link";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { listNotifications } from "@/modules/notifications";
import { markAllReadAction } from "./actions";

export const metadata: Metadata = { title: "Notificações" };

const fmt = (d: Date) =>
  d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function NotificationsPage() {
  const actor = await requireUser("/notificacoes");
  const items = await listNotifications(getDb(), actor);
  const unread = items.some((n) => !n.readAt);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Notificações</h1>
        {unread ? <InlineAction action={markAllReadAction} fields={{}} label="Marcar todas como lidas" /> : null}
      </div>
      {items.length === 0 ? (
        <p className="card text-slate-700">Nenhuma notificação.</p>
      ) : (
        <ul className="divide-y rounded-xl border border-slate-200 bg-white">
          {items.map((n) => (
            <li key={n.id} className={`space-y-1 p-4 ${n.readAt ? "" : "bg-brand-50"}`}>
              <p className="font-medium">
                {n.readAt ? null : <span className="sr-only">Não lida: </span>}
                {n.link ? (
                  <Link href={n.link} className="hover:underline">
                    {n.title}
                  </Link>
                ) : (
                  n.title
                )}
              </p>
              {n.body ? <p className="whitespace-pre-line text-sm text-slate-700">{n.body}</p> : null}
              <p className="text-xs text-slate-600">{fmt(n.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
