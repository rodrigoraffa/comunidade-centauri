import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, Field, Hidden, ImageField, Select } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { listForumAccess, listOrganizationForums } from "@/modules/forums";
import {
  getOrganizationPage,
  listInvitations,
  listMembers,
  LOGO_ACCEPT,
  logoUrl,
  MAX_LOGO_BYTES,
  ROLE_LABELS,
  ROLES_BY_TYPE,
} from "@/modules/organizations";
import {
  createPrivateForumAction,
  removeMemberAction,
  removeOrganizationLogoAction,
  reviewMembershipAction,
  revokeInvitationAction,
  setForumAccessAction,
  setMemberRoleAction,
  setOrganizationLogoAction,
  updateOrganizationAction,
} from "../../actions";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = { title: "Participantes e gestão" };

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

export default async function ManageOrganizationPage({ params }: PageProps<"/o/[slug]/gerenciar">) {
  const { slug } = await params;
  const actor = await requireUser(`/o/${slug}/gerenciar`);
  const db = getDb();
  const page = await getOrganizationPage(db, actor, slug);
  if (!page || !page.can.seeMembers) notFound();
  const { org } = page;
  const { rows, isManager } = await listMembers(db, actor, org.id);
  const invitations = isManager ? await listInvitations(db, actor, org.id) : [];
  const forums = isManager ? await listOrganizationForums(db, actor, org.id) : [];
  const selectedForums = await Promise.all(
    forums
      .filter((f) => f.access === "selected")
      .map(async (f) => ({ ...f, allowed: new Set((await listForumAccess(db, f.id)).map((a) => a.userId)) })),
  );
  const roleOptions = ROLES_BY_TYPE[org.type].map((r) => ({ value: r, label: ROLE_LABELS[r] }));
  const pending = rows.filter((r) => r.status === "pending");
  const active = rows.filter((r) => r.status === "active");

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/o/${org.slug}`} className="link text-sm">
          ← {org.name}
        </Link>
        <h1 className="mt-1 text-2xl font-bold">{isManager ? "Gestão" : "Participantes"}</h1>
      </div>

      {isManager && pending.length > 0 ? (
        <section className="card space-y-3" aria-labelledby="pedidos">
          <h2 id="pedidos" className="font-semibold">
            Pedidos de entrada ({pending.length})
          </h2>
          <ul className="divide-y">
            {pending.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href={`/u/${m.userId}`} className="link">
                  {m.name}
                </Link>
                <span className="flex flex-wrap gap-2">
                  <InlineAction
                    action={reviewMembershipAction}
                    fields={{ membershipId: m.id, approve: "true" }}
                    label="Aprovar"
                    variant="primary"
                  />
                  <InlineAction
                    action={reviewMembershipAction}
                    fields={{ membershipId: m.id, approve: "false" }}
                    label="Recusar"
                    variant="danger"
                  />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card space-y-3" aria-labelledby="participantes">
        <h2 id="participantes" className="font-semibold">
          Participantes ({active.length})
        </h2>
        <ul className="divide-y">
          {active.map((m) => (
            <li key={m.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <Link href={`/u/${m.userId}`} className="link">
                  {m.name}
                </Link>
                <span className="text-sm text-slate-600"> · {ROLE_LABELS[m.role]}</span>
              </div>
              {isManager ? (
                <div className="flex flex-wrap gap-2">
                  <InlineAction action={setMemberRoleAction} fields={{ membershipId: m.id }} label="Alterar papel">
                    <label className="sr-only" htmlFor={`role-${m.id}`}>
                      Novo papel de {m.name}
                    </label>
                    <select id={`role-${m.id}`} name="role" defaultValue={m.role} className="input w-auto py-1 text-sm">
                      {roleOptions.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </InlineAction>
                  {m.userId !== actor.userId ? (
                    <InlineAction
                      action={removeMemberAction}
                      fields={{ membershipId: m.id }}
                      label="Remover"
                      variant="danger"
                    />
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {isManager ? (
        <>
          <section className="card space-y-3" aria-labelledby="convites">
            <h2 id="convites" className="font-semibold">
              Convidar por link
            </h2>
            <p className="text-sm text-slate-700">
              A plataforma ainda não envia e-mails de convite. Crie o convite e mande o link pelo canal que preferir.
            </p>
            <InviteForm organizationId={org.id} roles={roleOptions} />
            {invitations.length > 0 ? (
              <ul className="divide-y text-sm">
                {invitations.map((i) => {
                  const status =
                    i.state === "accepted"
                      ? "Aceito"
                      : i.state === "revoked"
                        ? "Cancelado"
                        : i.state === "expired"
                          ? "Expirado"
                          : `Válido até ${fmt(i.expiresAt)}`;
                  const open = i.state === "open";
                  return (
                    <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        {i.email} · {ROLE_LABELS[i.role]} · {status}
                      </span>
                      {open ? (
                        <InlineAction
                          action={revokeInvitationAction}
                          fields={{ invitationId: i.id }}
                          label="Cancelar"
                          variant="danger"
                        />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>

          {selectedForums.map((f) => (
            <section key={f.id} className="card space-y-3" aria-labelledby={`acesso-${f.id}`}>
              <h2 id={`acesso-${f.id}`} className="font-semibold">
                Quem acessa o fórum “{f.name}”
              </h2>
              <p className="text-sm text-slate-700">Gestores sempre acessam. Escolha os demais participantes.</p>
              <ul className="divide-y">
                {active
                  .filter((m) => !["institutional_admin", "group_admin", "club_coordinator"].includes(m.role))
                  .map((m) => (
                    <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>{m.name}</span>
                      <InlineAction
                        action={setForumAccessAction}
                        fields={{ forumId: f.id, userId: m.userId, allow: f.allowed.has(m.userId) ? "false" : "true" }}
                        label={f.allowed.has(m.userId) ? "Retirar acesso" : "Liberar acesso"}
                      />
                    </li>
                  ))}
              </ul>
            </section>
          ))}

          {page.can.createPrivateForum ? (
            <section className="card space-y-3" aria-labelledby="novo-forum">
              <h2 id="novo-forum" className="font-semibold">
                Criar fórum interno
              </h2>
              <ActionForm action={createPrivateForumAction} submitLabel="Criar fórum">
                <Hidden values={{ organizationId: org.id }} />
                <Field name="name" label="Nome" required maxLength={120} />
                <Field name="description" label="Descrição" type="textarea" maxLength={1000} />
                <Select
                  name="access"
                  label="Quem participa"
                  options={[
                    { value: "organization", label: "Todos os participantes" },
                    { value: "selected", label: "Só pessoas escolhidas" },
                  ]}
                />
              </ActionForm>
            </section>
          ) : null}

          {page.can.edit ? (
            <section className="card space-y-3" aria-labelledby="dados">
              <h2 id="dados" className="font-semibold">
                Dados da página
              </h2>
              <ActionForm action={updateOrganizationAction} submitLabel="Salvar">
                <Hidden values={{ organizationId: org.id }} />
                <Field name="name" label="Nome" required maxLength={160} defaultValue={org.name} />
                <Field name="area" label="Área principal" maxLength={120} defaultValue={org.area ?? ""} />
                <Field
                  name="municipalityIbge"
                  label="Município (código IBGE)"
                  inputMode="numeric"
                  maxLength={7}
                  defaultValue={org.municipalityIbge ?? ""}
                />
                <Field
                  name="description"
                  label="Apresentação"
                  type="textarea"
                  maxLength={5000}
                  defaultValue={org.description ?? ""}
                />
              </ActionForm>
            </section>
          ) : null}

          {page.can.edit ? (
            <section className="card space-y-3" aria-labelledby="logo">
              <h2 id="logo" className="font-semibold">
                Logo
              </h2>
              {org.logoPath ? (
                <div className="flex flex-wrap items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- imagem servida pela rota própria (bucket privado) */}
                  <img
                    src={logoUrl(org.slug, org.logoPath)!}
                    alt={`Logo atual de ${org.name}`}
                    width={80}
                    height={80}
                    className="h-20 w-20 rounded-lg border bg-white object-contain"
                  />
                  <InlineAction
                    action={removeOrganizationLogoAction}
                    fields={{ organizationId: org.id }}
                    label="Remover logo"
                    variant="danger"
                  />
                </div>
              ) : (
                <p className="text-sm text-slate-700">A página ainda não tem logo.</p>
              )}
              <ActionForm action={setOrganizationLogoAction} submitLabel={org.logoPath ? "Trocar logo" : "Enviar logo"}>
                <Hidden values={{ organizationId: org.id }} />
                <ImageField
                  name="logo"
                  label={org.logoPath ? "Nova imagem" : "Imagem"}
                  accept={LOGO_ACCEPT}
                  maxBytes={MAX_LOGO_BYTES}
                  hint="PNG, JPEG ou WebP, até 1 MB. De preferência quadrado."
                />
              </ActionForm>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
