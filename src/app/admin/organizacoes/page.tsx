import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { listOrganizationsForAdmin } from "@/modules/admin";

export const metadata: Metadata = { title: "Organizações" };

const TYPE_LABELS: Record<string, string> = {
  school: "Escola",
  club: "Clube",
  independent_group: "Grupo independente",
  team: "Equipe",
  study_group: "Grupo de estudo",
};

export default async function AdminOrganizationsPage() {
  const actor = await requireAdmin();
  const orgs = await listOrganizationsForAdmin(getDb(), actor);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Organizações</h1>
      <p className="text-sm text-slate-600">
        Cadastro e gestão de escolas, clubes e grupos chegam na Fase 3. Aqui aparecem as organizações já existentes.
      </p>
      {orgs.length === 0 ? (
        <p className="card text-slate-700">Nenhuma organização cadastrada ainda.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead className="border-b text-slate-600">
              <tr>
                <th scope="col" className="py-2 pr-4">
                  Nome
                </th>
                <th scope="col" className="py-2 pr-4">
                  Tipo
                </th>
                <th scope="col" className="py-2 pr-4">
                  Endereço
                </th>
                <th scope="col" className="py-2">
                  Visibilidade
                </th>
              </tr>
            </thead>
            <tbody>
              {orgs.map((o) => (
                <tr key={o.id} className="border-b last:border-0">
                  <td className="py-2 pr-4 font-medium">{o.name}</td>
                  <td className="py-2 pr-4">{TYPE_LABELS[o.type] ?? o.type}</td>
                  <td className="py-2 pr-4 font-mono text-xs">{o.slug}</td>
                  <td className="py-2">{o.visibility}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
