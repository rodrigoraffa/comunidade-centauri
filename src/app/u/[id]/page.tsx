import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getPublicProfile } from "@/modules/accounts";
import { requireUser } from "@/modules/accounts/session";
import { recentPublicPosts } from "@/modules/forums";

export const metadata: Metadata = { title: "Perfil", robots: { index: false } };

/** Perfis só para quem tem conta; ocultos por padrão (só o nome), salvo escolha da pessoa. */
export default async function ProfilePage({ params }: PageProps<"/u/[id]">) {
  const { id } = await params;
  const actor = await requireUser(`/u/${id}`);
  const db = getDb();
  const profile = await getPublicProfile(db, actor, id);
  if (!profile) notFound();
  const posts = profile.full ? await recentPublicPosts(db, profile.id) : [];
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="card space-y-2">
        <h1 className="text-2xl font-bold">{profile.displayName}</h1>
        {profile.full ? (
          <>
            {profile.bio ? <p className="whitespace-pre-line">{profile.bio}</p> : null}
            {profile.createdAt ? (
              <p className="text-sm text-slate-600">
                Na comunidade desde {profile.createdAt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-slate-700">Esta pessoa preferiu manter o perfil reservado.</p>
        )}
        {profile.isSelf ? (
          <p className="text-sm">
            Este é o seu perfil.{" "}
            <Link href="/conta" className="link">
              Editar
            </Link>
          </p>
        ) : null}
      </div>
      {posts.length > 0 ? (
        <section className="card space-y-2" aria-labelledby="atividade">
          <h2 id="atividade" className="font-semibold">
            Participações recentes nos fóruns públicos
          </h2>
          <ul className="list-inside list-disc text-sm">
            {posts.map((p, i) => (
              <li key={`${p.topicId}-${i}`}>
                <Link href={`/forum/t/${p.topicId}`} className="link">
                  {p.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
