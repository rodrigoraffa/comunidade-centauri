import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { getAdminStats } from "@/modules/admin";

export const metadata: Metadata = { title: "Painel" };

const ORG_LABELS: Record<string, string> = {
  school: "Escolas",
  club: "Clubes",
  independent_group: "Grupos independentes",
  team: "Equipes",
  study_group: "Grupos de estudo",
  superclub: "Superclube",
};

export default async function AdminHome() {
  const actor = await requireAdmin();
  const stats = await getAdminStats(getDb(), actor);
  const tiles = [
    { label: "Usuários", value: stats.users },
    { label: "Contas bloqueadas", value: stats.blockedUsers },
    ...Object.entries(ORG_LABELS).map(([k, label]) => ({ label, value: stats.organizationsByType[k] ?? 0 })),
  ];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Visão geral</h1>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="card">
            <dt className="text-sm text-slate-600">{t.label}</dt>
            <dd className="mt-1 text-3xl font-bold tabular-nums text-brand-800">{t.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-slate-600">
        Filiações, pagamentos, conteúdos, Selo e chamados entram no painel nas próximas fases.
      </p>
    </div>
  );
}
