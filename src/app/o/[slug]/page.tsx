import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Field, Hidden, Select } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { listOrganizationForums } from "@/modules/forums";
import { getOrganizationCategory, RULES } from "@/modules/gamification";
import { getOrganizationPage, logoUrl, ORGANIZATION_TYPE_LABELS, ROLE_LABELS } from "@/modules/organizations";
import { schoolSeal } from "@/modules/seal";
import { ReportForm } from "@/app/forum/report-form";
import { createClubAction, leaveOrganizationAction, requestMembershipAction } from "../actions";

export async function generateMetadata({ params }: PageProps<"/o/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const page = await getOrganizationPage(getDb(), await getCurrentActor(), slug);
  return { title: page?.org.name ?? "Organização" };
}

export default async function OrganizationPage({ params }: PageProps<"/o/[slug]">) {
  const { slug } = await params;
  const actor = await getCurrentActor();
  const db = getDb();
  const page = await getOrganizationPage(db, actor, slug);
  if (!page) notFound();
  const { org, can } = page;
  const forums = can.seeMembers ? await listOrganizationForums(db, actor, org.id) : [];
  const seal = org.type === "school" ? await schoolSeal(db, org.id) : null;
  const category = org.type === "school" ? null : await getOrganizationCategory(db, org.id);
  const mine = page.myMembership;
  const logo = logoUrl(org.slug, org.logoPath);

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="space-y-6">
        <header className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
            {ORGANIZATION_TYPE_LABELS[org.type]}
            {page.parent ? (
              <>
                {" "}
                de{" "}
                <Link href={`/o/${page.parent.slug}`} className="link">
                  {page.parent.name}
                </Link>
              </>
            ) : null}
          </p>
          <div className="flex items-center gap-4">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- imagem servida pela rota própria (bucket privado)
              <img
                src={logo}
                alt={`Logo de ${org.name}`}
                width={80}
                height={80}
                className="h-20 w-20 shrink-0 rounded-lg border bg-white object-contain"
              />
            ) : null}
            <div className="space-y-1">
              <h1 className="text-3xl font-bold">{org.name}</h1>
              {org.area ? <p className="text-slate-700">{org.area}</p> : null}
              {org.city || org.foundedOn ? (
                <p className="text-sm text-slate-600">
                  {[
                    [org.city, org.state].filter(Boolean).join("/"),
                    org.foundedOn
                      ? `desde ${new Date(`${org.foundedOn}T12:00:00Z`).toLocaleDateString("pt-BR")}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}
              {org.website || org.socialLinks ? (
                <p className="text-sm">
                  {org.website ? (
                    <a href={org.website} className="link" rel="nofollow noopener noreferrer" target="_blank">
                      Site oficial
                    </a>
                  ) : null}
                  {org.website && org.socialLinks ? " · " : null}
                  {org.socialLinks ? <span className="text-slate-700">{org.socialLinks}</span> : null}
                </p>
              ) : null}
            </div>
          </div>
          {seal ? (
            <p>
              <Link
                href={`/selo/verificar/${seal.code}`}
                className="inline-block rounded bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-950"
              >
                Selo Centauri {seal.level}
              </Link>
            </p>
          ) : null}
          {org.status === "pending" ? (
            <p
              role="status"
              className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950"
            >
              Cadastro em análise pela equipe Centauri. A escola ainda não aparece para o público.
            </p>
          ) : null}
          {org.status === "rejected" ? (
            <p role="status" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
              Cadastro recusado{org.reviewNote ? `: ${org.reviewNote}` : "."}
            </p>
          ) : null}
        </header>

        {org.description ? (
          <section className="card">
            <h2 className="sr-only">Apresentação</h2>
            <p className="whitespace-pre-line">{org.description}</p>
          </section>
        ) : null}

        {page.children.length > 0 ? (
          <section className="card space-y-2" aria-labelledby="vinculados">
            <h2 id="vinculados" className="font-semibold">
              Clubes e grupos vinculados
            </h2>
            <ul className="list-inside list-disc">
              {page.children.map((c) => (
                <li key={c.slug}>
                  <Link href={`/o/${c.slug}`} className="link">
                    {c.name}
                  </Link>{" "}
                  <span className="text-sm text-slate-600">({ORGANIZATION_TYPE_LABELS[c.type]})</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {can.seeMembers ? (
          <section className="card space-y-2" aria-labelledby="foruns">
            <h2 id="foruns" className="font-semibold">
              Fóruns internos
            </h2>
            {forums.length === 0 ? (
              <p className="text-sm text-slate-700">
                Nenhum fórum interno ainda.{" "}
                {can.manage && !can.createPrivateForum ? (
                  <>
                    Fóruns privados ficam disponíveis com a{" "}
                    <Link href="/planos" className="link">
                      filiação da organização
                    </Link>
                    .
                  </>
                ) : null}
              </p>
            ) : (
              <ul className="list-inside list-disc">
                {forums.map((f) => (
                  <li key={f.id}>
                    <Link href={`/forum/${f.id}`} className="link">
                      {f.name}
                    </Link>
                    {f.access === "selected" ? (
                      <span className="text-sm text-slate-600"> (acesso restrito)</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {can.createClub ? (
          <section className="card space-y-3" aria-labelledby="novo-clube">
            <h2 id="novo-clube" className="font-semibold">
              Criar clube, equipe ou grupo de estudo da escola
            </h2>
            <ActionForm action={createClubAction} submitLabel="Criar">
              <Hidden values={{ schoolId: org.id }} />
              <Select
                name="type"
                label="Tipo"
                options={[
                  { value: "club", label: "Clube" },
                  { value: "team", label: "Equipe" },
                  { value: "study_group", label: "Grupo de estudo" },
                ]}
              />
              <Field name="name" label="Nome" required maxLength={160} />
              <Field name="area" label="Área principal" maxLength={120} />
            </ActionForm>
          </section>
        ) : null}
      </div>

      <aside className="space-y-4">
        {category ? (
          <section className="card space-y-2" aria-labelledby="categoria">
            <h2 id="categoria" className="font-semibold">
              Categoria
            </h2>
            <p className="text-2xl font-bold text-brand-700">{category.category}</p>
            <p className="text-sm">
              {category.points} {category.points === 1 ? "ponto" : "pontos"} nos últimos 12 meses.
              {category.next ? ` Faltam ${category.next.missing} para ${category.next.name}.` : " Categoria máxima."}
            </p>
            <details className="text-sm">
              <summary className="cursor-pointer text-brand-700">Como o clube ganha pontos</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
                <li>
                  Membro ativo: {RULES.members.points} pontos cada (até {RULES.members.cap})
                </li>
                <li>
                  Tópico ou resposta no fórum: {RULES.forumPosts.points} ponto cada (até {RULES.forumPosts.cap})
                </li>
                <li>
                  Material publicado na Biblioteca: {RULES.libraryMaterials.points} cada (até{" "}
                  {RULES.libraryMaterials.cap})
                </li>
                <li>
                  Projeto Makers publicado: {RULES.makerProjects.points} cada (até {RULES.makerProjects.cap})
                </li>
                <li>
                  Certificado de curso ou evento: {RULES.certificates.points} cada (até {RULES.certificates.cap})
                </li>
                <li>Plano feito em “Crie seu clube de astronomia”: {RULES.wizardPlans.points}</li>
                <li>Filiação do clube ativa: {RULES.affiliation.points}</li>
                <li>Selo Centauri vigente: Bronze 40, Prata 70, Ouro 100</li>
                <li>Conteúdo ocultado pela moderação: menos 5 cada</li>
              </ul>
            </details>
          </section>
        ) : null}
        <section className="card space-y-3" aria-labelledby="participar">
          <h2 id="participar" className="font-semibold">
            Participação
          </h2>
          <p className="text-sm">
            {page.memberCount} {page.memberCount === 1 ? "participante" : "participantes"}
          </p>
          {mine && mine.status === "active" ? (
            <>
              <p className="text-sm">
                Você participa como <strong>{ROLE_LABELS[mine.role]}</strong>.
              </p>
              <InlineAction
                action={leaveOrganizationAction}
                fields={{ organizationId: org.id }}
                label="Sair da organização"
                variant="danger"
              />
            </>
          ) : mine && mine.status === "pending" ? (
            <p className="text-sm">Seu pedido de entrada está em análise.</p>
          ) : can.join ? (
            <InlineAction
              action={requestMembershipAction}
              fields={{ organizationId: org.id }}
              label="Pedir para participar"
              variant="primary"
            />
          ) : !actor.userId && org.status === "active" ? (
            <Link href={`/entrar?next=/o/${org.slug}`} className="link text-sm">
              Entre para pedir participação
            </Link>
          ) : null}
          {can.manage ? (
            <Link href={`/o/${org.slug}/gerenciar`} className="btn-secondary w-full">
              Gerenciar
            </Link>
          ) : null}
          {can.seeMembers ? (
            <Link href={`/o/${org.slug}/gerenciar`} className="link block text-sm">
              Ver participantes
            </Link>
          ) : null}
        </section>

        <section className="card space-y-2" aria-labelledby="responsaveis">
          <h2 id="responsaveis" className="font-semibold">
            Responsáveis
          </h2>
          {page.responsible.length === 0 ? (
            <p className="text-sm text-slate-700">Nenhum responsável indicado.</p>
          ) : !actor.userId ? (
            // Área pública (D-040): nomes de pessoas só para quem tem conta.
            <p className="text-sm text-slate-700">
              {page.responsible.length === 1 ? "1 responsável" : `${page.responsible.length} responsáveis`}.{" "}
              <Link href="/entrar" className="link">
                Entre
              </Link>{" "}
              para ver quem são.
            </p>
          ) : (
            <ul className="space-y-1 text-sm">
              {page.responsible.map((r) => (
                <li key={`${r.userId}-${r.role}`}>
                  <Link href={`/u/${r.userId}`} className="link">
                    {r.name}
                  </Link>{" "}
                  <span className="text-slate-600">· {ROLE_LABELS[r.role]}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {actor.userId && org.status === "active" ? (
          <ReportForm targetType="organization" targetId={org.id} label="Denunciar esta página" />
        ) : null}
      </aside>
    </div>
  );
}
