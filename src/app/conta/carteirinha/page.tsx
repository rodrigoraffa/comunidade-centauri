import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ActionForm, Select } from "@/components/form";
import { getDb } from "@/lib/db";
import { getMemberCard } from "@/modules/accounts";
import { getSessionEmail, requireUser } from "@/modules/accounts/session";
import { logoUrl, ORGANIZATION_TYPE_LABELS, ROLE_LABELS } from "@/modules/organizations";
import { setCardOrganizationAction } from "./actions";

export const metadata: Metadata = { title: "Meus dados de membro" };

const PLATFORM_ROLE_LABELS: Record<string, string> = {
  moderator: "Moderador",
  centauri_admin: "Administrador Centauri",
  super_admin: "Superadministrador",
};

const MEMBERSHIP_STATUS: Record<string, string> = {
  active: "Ativo",
  pending: "Pedido em análise",
  invited: "Convidado",
};

const fmtDate = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" }).format(d);
const fmtMonth = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" }).format(d);

export default async function MemberPage() {
  const actor = await requireUser("/conta/carteirinha");
  const [card, email] = await Promise.all([getMemberCard(getDb(), actor), getSessionEmail()]);
  if (!card) return null;
  const org = card.cardOrganization;
  const orgLogo = org ? logoUrl(org.slug, org.logoPath) : null;
  const name = card.fullName ?? card.displayName;

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Meus dados de membro</h1>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,26rem)_1fr]">
        <section aria-labelledby="carteirinha" className="space-y-4">
          <h2 id="carteirinha" className="text-lg font-semibold">
            Carteirinha virtual
          </h2>
          <article
            aria-label={`Carteirinha de membro de ${name}`}
            className="starfield relative overflow-hidden rounded-2xl p-6 text-white shadow-lg"
          >
            <div className="flex items-center gap-3">
              <Image src="/logo-centauri.png" alt="" width={48} height={48} className="h-12 w-12" />
              <div>
                <p className="display text-lg leading-tight text-star-400">Comunidade Centauri</p>
                <p className="text-xs uppercase tracking-wider text-brand-100">Carteirinha de membro</p>
              </div>
            </div>
            <dl className="mt-6 grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <dt className="text-xs uppercase tracking-wider text-brand-100">Nome</dt>
                <dd className="text-xl font-semibold">{name}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs uppercase tracking-wider text-brand-100">Clube</dt>
                <dd className="flex items-center gap-3 font-semibold">
                  {orgLogo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- imagem servida pela rota própria (bucket privado)
                    <img
                      src={orgLogo}
                      alt=""
                      width={40}
                      height={40}
                      className="h-10 w-10 rounded-md bg-white object-contain"
                    />
                  ) : null}
                  {org ? (
                    <span>
                      {org.name}
                      <span className="block text-sm font-normal text-brand-100">
                        {ORGANIZATION_TYPE_LABELS[org.type]} · {ROLE_LABELS[org.role]}
                      </span>
                    </span>
                  ) : (
                    "Ainda sem clube"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-brand-100">Categoria do clube</dt>
                <dd className="font-semibold text-star-400">
                  {card.category ? card.category.category : org ? "Escola, sem categoria" : "Sem clube"}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-brand-100">Membro desde</dt>
                <dd className="font-semibold">{fmtMonth(card.memberSince)}</dd>
              </div>
              {actor.entitlements.supporter ? (
                <div className="col-span-2">
                  <dt className="text-xs uppercase tracking-wider text-brand-100">Programa</dt>
                  <dd className="font-semibold text-star-400">Membro Apoiador da Comunidade Centauri</dd>
                </div>
              ) : null}
              {card.affiliations.length > 0 ? (
                <div className="col-span-2">
                  <dt className="text-xs uppercase tracking-wider text-brand-100">Filiação</dt>
                  <dd className="font-semibold">Filiado até {fmtDate(card.affiliations[0]!.endsAt)}</dd>
                </div>
              ) : null}
            </dl>
          </article>
          {card.fullName ? null : (
            <p className="text-sm text-slate-700">
              A carteirinha mostra o seu nome de exibição.{" "}
              <Link href="/conta" className="link">
                Informe o nome completo no seu perfil
              </Link>{" "}
              para que ele apareça aqui.
            </p>
          )}
          {org ? null : (
            <p className="text-sm text-slate-700">
              Participe de um clube ou grupo para que ele apareça na carteirinha.{" "}
              <Link href="/organizacoes" className="link">
                Encontrar clubes e grupos
              </Link>
            </p>
          )}
          {card.eligibleOrganizations.length > 1 ? (
            <div className="card">
              <ActionForm action={setCardOrganizationAction} submitLabel="Mostrar na carteirinha">
                <Select
                  name="organizationId"
                  label="Organização da carteirinha"
                  defaultValue={org?.id}
                  options={card.eligibleOrganizations.map((o) => ({
                    value: o.id,
                    label: `${o.name} (${ORGANIZATION_TYPE_LABELS[o.type]})`,
                  }))}
                />
              </ActionForm>
            </div>
          ) : null}
        </section>

        <section aria-labelledby="dados" className="card space-y-4">
          <h2 id="dados" className="text-lg font-semibold">
            Dados de membro
          </h2>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-slate-600">Nome completo</dt>
              <dd className="font-medium">{card.fullName ?? "Não informado"}</dd>
            </div>
            <div>
              <dt className="text-sm text-slate-600">Nome de exibição</dt>
              <dd className="font-medium">{card.displayName}</dd>
            </div>
            <div>
              <dt className="text-sm text-slate-600">E-mail</dt>
              <dd className="font-medium break-all">{email ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-sm text-slate-600">Membro desde</dt>
              <dd className="font-medium">{fmtDate(card.memberSince)}</dd>
            </div>
            {card.platformRoles.length > 0 ? (
              <div className="sm:col-span-2">
                <dt className="text-sm text-slate-600">Papéis na plataforma</dt>
                <dd className="font-medium">
                  {card.platformRoles.map((r) => PLATFORM_ROLE_LABELS[r] ?? r).join(", ")}
                </dd>
              </div>
            ) : null}
          </dl>

          <h3 className="pt-2 font-semibold">Organizações</h3>
          {card.organizations.length === 0 ? (
            <p className="text-sm text-slate-700">Você ainda não participa de nenhuma organização.</p>
          ) : (
            <ul className="divide-y divide-slate-200 text-sm">
              {card.organizations.map((o) => (
                <li key={o.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <Link href={`/o/${o.slug}`} className="link">
                    {o.name}
                  </Link>
                  <span className="text-slate-700">
                    {ORGANIZATION_TYPE_LABELS[o.type]} · {ROLE_LABELS[o.role]}
                    {o.status !== "active" ? ` · ${MEMBERSHIP_STATUS[o.status] ?? o.status}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <h3 className="pt-2 font-semibold">Filiação</h3>
          {card.affiliations.length === 0 ? (
            <p className="text-sm text-slate-700">
              Nenhuma filiação ativa.{" "}
              <Link href="/filiacao" className="link">
                Conhecer a filiação
              </Link>
            </p>
          ) : (
            <ul className="space-y-1 text-sm">
              {card.affiliations.map((a) => (
                <li key={`${a.label}-${a.planName}`}>
                  {a.label}: {a.planName}, válida até {fmtDate(a.endsAt)}
                </li>
              ))}
            </ul>
          )}

          <p className="pt-2 text-sm">
            <Link href="/conta" className="link">
              Editar perfil
            </Link>{" "}
            ·{" "}
            <Link href="/organizacoes/minhas" className="link">
              Minhas organizações
            </Link>{" "}
            ·{" "}
            <Link href="/conta/filiacoes" className="link">
              Filiações e pagamentos
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
