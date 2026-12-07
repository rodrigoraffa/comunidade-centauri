import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Field, Hidden } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { DELETED_PLACEHOLDER, getTopic, HIDDEN_PLACEHOLDER } from "@/modules/forums";
import { deletePostAction, lockTopicAction, replyAction } from "../../actions";
import { ReportForm } from "../../report-form";
import { EditPost } from "./post-tools";

export async function generateMetadata({ params }: PageProps<"/forum/t/[id]">): Promise<Metadata> {
  const { id } = await params;
  const data = await getTopic(getDb(), await getCurrentActor(), id);
  return { title: data?.topic.title ?? "Tópico" };
}

const fmt = (d: Date) =>
  d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function TopicPage({ params }: PageProps<"/forum/t/[id]">) {
  const { id } = await params;
  const actor = await getCurrentActor();
  const data = await getTopic(getDb(), actor, id);
  if (!data) notFound();
  const { topic, ctx, posts } = data;

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/forum/${ctx.forum.id}`} className="link text-sm">
          ← {ctx.forum.name}
        </Link>
        <h1 className="mt-1 text-2xl font-bold">{topic.title}</h1>
        {topic.lockedAt ? <p className="text-sm text-slate-600">Tópico fechado para novas respostas.</p> : null}
        {topic.hiddenAt ? (
          <p
            role="status"
            className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950"
          >
            Este tópico está oculto pela moderação{topic.hiddenReason ? `: ${topic.hiddenReason}` : "."}
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-3">
          {ctx.canModerate ? (
            <InlineAction
              action={lockTopicAction}
              fields={{ topicId: topic.id, locked: topic.lockedAt ? "false" : "true" }}
              label={topic.lockedAt ? "Reabrir tópico" : "Fechar tópico"}
            />
          ) : null}
          {actor.userId && topic.authorId !== actor.userId && !topic.hiddenAt ? (
            <ReportForm targetType="topic" targetId={topic.id} label="Denunciar tópico" />
          ) : null}
        </div>
      </div>

      <ol className="space-y-3">
        {posts.map((p, index) => (
          <li key={p.id} className="card space-y-2" aria-label={`Mensagem ${index + 1} de ${p.author}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-slate-600">
              <span>
                {p.authorId && actor.userId ? (
                  <Link href={`/u/${p.authorId}`} className="font-semibold text-slate-900 hover:underline">
                    {p.author}
                  </Link>
                ) : (
                  <span className="font-semibold text-slate-900">{p.author}</span>
                )}
              </span>
              <span>
                {fmt(p.createdAt)}
                {p.editedAt ? " · editada" : ""}
              </span>
            </div>
            {p.state === "deleted" ? (
              <p className="italic text-slate-600">{DELETED_PLACEHOLDER}</p>
            ) : (
              <>
                {p.state === "hidden" ? (
                  <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-1 text-sm text-amber-950">
                    {HIDDEN_PLACEHOLDER}
                    {p.hiddenReason ? ` Motivo: ${p.hiddenReason}` : ""}
                  </p>
                ) : null}
                {p.body !== null ? <p className="whitespace-pre-line break-words">{p.body}</p> : null}
              </>
            )}
            {p.state === "visible" ? (
              <div className="flex flex-wrap items-start gap-4">
                {p.mine && ctx.canPost ? <EditPost postId={p.id} body={p.body ?? ""} /> : null}
                {p.mine ? (
                  <InlineAction action={deletePostAction} fields={{ postId: p.id }} label="Apagar" variant="danger" />
                ) : null}
                {actor.userId && !p.mine ? <ReportForm targetType="post" targetId={p.id} /> : null}
              </div>
            ) : null}
          </li>
        ))}
      </ol>

      {data.canReply ? (
        <section className="card space-y-3" aria-labelledby="responder">
          <h2 id="responder" className="text-lg font-semibold">
            Responder
          </h2>
          <ActionForm action={replyAction} submitLabel="Publicar resposta">
            <Hidden values={{ topicId: topic.id }} />
            <Field name="body" label="Sua resposta" type="textarea" required maxLength={10000} />
          </ActionForm>
        </section>
      ) : !actor.userId ? (
        <p className="card">
          <Link href={`/entrar?next=/forum/t/${topic.id}`} className="link">
            Entre
          </Link>{" "}
          para responder.
        </p>
      ) : null}
    </div>
  );
}
