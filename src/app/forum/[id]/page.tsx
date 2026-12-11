import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Field, Hidden } from "@/components/form";
import { SupporterLock } from "@/components/supporter-lock";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { listTopics, loadForumContext, RATE_LIMITS } from "@/modules/forums";
import { isPostingSuspended } from "@/modules/permissions";
import { createTopicAction } from "../actions";

export const metadata: Metadata = { title: "Fórum" };

const fmt = (d: Date) =>
  d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function ForumPage({ params }: PageProps<"/forum/[id]">) {
  const { id } = await params;
  const actor = await getCurrentActor();
  const db = getDb();
  const ctx = await loadForumContext(db, actor, id);
  if (!ctx) notFound();
  if (!ctx.canRead) {
    // Fórum exclusivo: mostra só o nome e o convite, sem carregar tópicos (D-039).
    if (!ctx.exclusive) notFound();
    return (
      <div className="space-y-6">
        <Link href="/forum" className="link text-sm">
          ← Fóruns
        </Link>
        <h1 className="text-2xl font-bold">{ctx.forum.name}</h1>
        <SupporterLock loggedIn={Boolean(actor.userId)}>
          Este é um fórum exclusivo dos Membros Apoiadores da Comunidade Centauri.
        </SupporterLock>
      </div>
    );
  }
  const { topics } = await listTopics(db, actor, id);
  const suspended = isPostingSuspended(actor);

  return (
    <div className="space-y-6">
      <div>
        {ctx.organization ? (
          <Link href={`/o/${ctx.organization.slug}`} className="link text-sm">
            ← {ctx.organization.name}
          </Link>
        ) : (
          <Link href="/forum" className="link text-sm">
            ← Fóruns
          </Link>
        )}
        <h1 className="mt-1 text-2xl font-bold">{ctx.forum.name}</h1>
        {ctx.forum.description ? <p className="text-slate-700">{ctx.forum.description}</p> : null}
        {ctx.organization ? (
          <p className="text-sm text-slate-600">Fórum interno: só participantes autorizados leem e publicam.</p>
        ) : null}
      </div>

      {topics.length === 0 ? (
        <p className="card text-slate-700">Nenhum tópico ainda.</p>
      ) : (
        <ul className="divide-y rounded-xl border border-slate-200 bg-white">
          {topics.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
              <div>
                <Link href={`/forum/t/${t.id}`} className="font-medium hover:underline">
                  {t.title}
                </Link>
                {t.lockedAt ? <span className="ml-2 text-xs text-slate-600">(fechado)</span> : null}
                {t.hiddenAt ? <span className="ml-2 text-xs text-red-800">(oculto)</span> : null}
                <p className="text-sm text-slate-600">por {t.author ?? "Conta removida"}</p>
              </div>
              <span className="text-sm text-slate-600">
                {t.replies} {t.replies === 1 ? "resposta" : "respostas"} · {fmt(t.lastPostAt)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {ctx.canPost ? (
        <section className="card space-y-3" aria-labelledby="novo-topico">
          <h2 id="novo-topico" className="text-lg font-semibold">
            Abrir tópico
          </h2>
          <ActionForm action={createTopicAction} submitLabel="Publicar tópico">
            <Hidden values={{ forumId: ctx.forum.id }} />
            <Field name="title" label="Título" required maxLength={160} />
            <Field
              name="body"
              label="Mensagem"
              type="textarea"
              required
              maxLength={10000}
              hint={`Texto simples. Não publique telefone, endereço ou dados de outras pessoas. Limite: ${RATE_LIMITS.topicsPerHour} tópicos por hora.`}
            />
          </ActionForm>
        </section>
      ) : suspended ? (
        <p className="card text-slate-700">Sua conta está temporariamente suspensa de publicar.</p>
      ) : !actor.userId ? (
        <p className="card">
          <Link href={`/entrar?next=/forum/${ctx.forum.id}`} className="link">
            Entre
          </Link>{" "}
          para abrir um tópico.
        </p>
      ) : null}
    </div>
  );
}
