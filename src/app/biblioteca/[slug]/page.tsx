import type { Metadata } from "next";
import Link from "next/link";
import { SupporterLock } from "@/components/supporter-lock";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { formatBytes } from "@/lib/format";
import { ACCESS_LABELS, FILE_TYPE_INFO, getMaterialPage, KIND_LABELS, STATUS_LABELS } from "@/modules/library";

export async function generateMetadata({ params }: PageProps<"/biblioteca/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const page = await getMaterialPage(getDb(), await getCurrentActor(), slug);
  return page ? { title: page.material.title, description: page.material.summary } : { title: "Material" };
}

export default async function MaterialPage({ params }: PageProps<"/biblioteca/[slug]">) {
  const { slug } = await params;
  const actor = await getCurrentActor();
  const page = await getMaterialPage(getDb(), actor, slug);
  if (!page) notFound();
  const { material: m, can } = page;
  const listPath = m.kind === "maker" ? "/makers" : "/biblioteca";

  return (
    <article className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="space-y-5">
        <div>
          <Link href={listPath} className="link text-sm">
            ← {KIND_LABELS[m.kind]}
          </Link>
          <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-brand-700">
            {page.category?.name ?? "Sem área"}
          </p>
          <h1 className="text-3xl font-bold">{m.title}</h1>
          {m.status !== "published" ? (
            <p
              role="status"
              className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950"
            >
              Situação: {STATUS_LABELS[m.status]}. Só você e a equipe Centauri veem esta página.
              {m.status === "rejected" && m.reviewNote ? ` Orientação da revisão: ${m.reviewNote}` : ""}
            </p>
          ) : null}
        </div>
        <p className="text-lg text-slate-800">{m.summary}</p>

        {page.videoId ? (
          <div className="aspect-video overflow-hidden rounded-xl bg-black">
            <iframe
              className="h-full w-full"
              src={`https://www.youtube-nocookie.com/embed/${page.videoId}`}
              title={`Vídeo: ${m.title}`}
              allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        ) : null}

        {page.locked ? (
          <SupporterLock loggedIn={Boolean(actor.userId)}>
            O passo a passo, a lista de materiais e os arquivos dos projetos Centauri Makers são exclusivos dos Membros
            Apoiadores.
          </SupporterLock>
        ) : null}

        {m.body ? (
          <section className="card space-y-2" aria-labelledby="conteudo">
            <h2 id="conteudo" className="text-lg font-semibold">
              {m.kind === "maker" ? "Passo a passo" : "Descrição"}
            </h2>
            <p className="whitespace-pre-line">{m.body}</p>
          </section>
        ) : null}

        {m.billOfMaterials ? (
          <section className="card space-y-2" aria-labelledby="lista">
            <h2 id="lista" className="text-lg font-semibold">
              Lista de materiais
            </h2>
            <ul className="list-inside list-disc">
              {m.billOfMaterials
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean)
                .map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
            </ul>
          </section>
        ) : null}
      </div>

      <aside className="space-y-4">
        <section className="card space-y-3" aria-labelledby="arquivos">
          <h2 id="arquivos" className="font-semibold">
            Arquivos
          </h2>
          <p className="text-sm text-slate-700">Acesso: {ACCESS_LABELS[m.access]}</p>
          {page.locked ? (
            <p className="text-sm text-slate-700">Os arquivos deste projeto são exclusivos dos Membros Apoiadores.</p>
          ) : page.files.length === 0 ? (
            <p className="text-sm text-slate-700">Nenhum arquivo anexado.</p>
          ) : can.download || can.edit ? (
            <ul className="space-y-2 text-sm">
              {page.files.map((f) => (
                <li key={f.id}>
                  {/* Rota que confere a permissão e gera link temporário. */}
                  <a href={`/biblioteca/arquivo/${f.id}?de=/biblioteca/${m.slug}`} className="link" download>
                    {f.originalName}
                  </a>{" "}
                  <span className="text-slate-600">
                    ({FILE_TYPE_INFO[f.fileType]?.label ?? f.fileType}, {formatBytes(f.sizeBytes)})
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm">
              {page.files.length} {page.files.length === 1 ? "arquivo" : "arquivos"}.{" "}
              {m.access === "registered" ? (
                <>
                  <Link href={`/entrar?next=/biblioteca/${m.slug}`} className="link">
                    Entre
                  </Link>{" "}
                  ou{" "}
                  <Link href="/cadastrar" className="link">
                    crie sua conta
                  </Link>{" "}
                  para baixar.
                </>
              ) : (
                <>
                  Disponível para filiados.{" "}
                  <Link href="/filiacao" className="link">
                    Conheça a filiação
                  </Link>
                  .
                </>
              )}
            </p>
          )}
        </section>

        <section className="card space-y-1 text-sm" aria-labelledby="ficha">
          <h2 id="ficha" className="font-semibold">
            Ficha
          </h2>
          <p>
            <strong>Autoria:</strong> {m.authorCredit}
          </p>
          <p>
            <strong>Licença:</strong> {m.license}
          </p>
          {m.educationLevel ? (
            <p>
              <strong>Nível escolar:</strong> {m.educationLevel}
            </p>
          ) : null}
          {m.olympiad ? (
            <p>
              <strong>Olimpíada:</strong> {m.olympiad}
            </p>
          ) : null}
          {m.tags.length > 0 ? (
            <p>
              <strong>Temas:</strong> {m.tags.join(", ")}
            </p>
          ) : null}
          {page.submitter ? (
            <p>
              <strong>Enviado por:</strong> {page.submitter}
            </p>
          ) : null}
        </section>

        {can.edit || can.review ? (
          <Link href={`/biblioteca/${m.slug}/editar`} className="btn-secondary w-full">
            {can.edit ? "Editar" : "Abrir na revisão"}
          </Link>
        ) : null}
      </aside>
    </article>
  );
}
