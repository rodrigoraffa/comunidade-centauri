import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { listUsers } from "@/modules/admin";
import { can } from "@/modules/permissions";
import { BlockForm, RoleForm } from "./user-actions";

export const metadata: Metadata = { title: "Usuários" };

const dateFmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/usuarios">) {
  const actor = await requireAdmin("users.list");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q : undefined;
  const page = typeof params.pagina === "string" ? Number(params.pagina) || 1 : 1;
  const { rows, total, pageSize } = await listUsers(getDb(), actor, { q, page });
  const canBlock = can(actor, "user.block");
  const canRoles = can(actor, "platform_roles.manage");
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => `/admin/usuarios?${new URLSearchParams({ ...(q ? { q } : {}), pagina: String(p) })}`;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Usuários</h1>
      <form role="search" className="flex gap-2" action="/admin/usuarios">
        <label htmlFor="q" className="sr-only">
          Buscar por nome ou e-mail
        </label>
        <input id="q" name="q" defaultValue={q} placeholder="Buscar por nome ou e-mail" className="input max-w-sm" />
        <button type="submit" className="btn-secondary">
          Buscar
        </button>
      </form>
      <p className="text-sm text-slate-600">
        {total} {total === 1 ? "usuário" : "usuários"}
      </p>

      <ul className="space-y-3">
        {rows.map((u) => (
          <li key={u.id} className="card space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">
                  {u.displayName}
                  {u.status === "blocked" ? (
                    <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-900">
                      bloqueada
                    </span>
                  ) : u.status === "pending_guardian" ? (
                    <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                      aguardando responsável
                    </span>
                  ) : null}
                </p>
                <p className="truncate text-sm text-slate-600">{u.email}</p>
              </div>
              <p className="text-xs text-slate-600">
                Desde {dateFmt.format(u.createdAt)}
                {u.lastSignInAt ? ` · último acesso ${dateFmt.format(u.lastSignInAt)}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              {canRoles ? (
                <RoleForm userId={u.id} roles={u.roles} />
              ) : (
                <p className="text-xs text-slate-600">{u.roles.join(", ")}</p>
              )}
              {canBlock && u.id !== actor.userId && u.status !== "pending_guardian" ? (
                <BlockForm userId={u.id} blocked={u.status === "blocked"} name={u.displayName} />
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      {pages > 1 ? (
        <nav aria-label="Paginação" className="flex items-center gap-3 text-sm">
          {page > 1 ? (
            <Link className="link" href={href(page - 1)}>
              Anterior
            </Link>
          ) : null}
          <span>
            Página {page} de {pages}
          </span>
          {page < pages ? (
            <Link className="link" href={href(page + 1)}>
              Próxima
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
