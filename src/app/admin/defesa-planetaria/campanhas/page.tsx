import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import {
  CAMPAIGN_STATUS_LABELS,
  formatPeriod,
  listCampaignsForAdmin,
  listTemplates,
} from "@/modules/planetary-defense";
import { createCampaignAction } from "../actions";
import { PdNav } from "../_nav";
import { CampaignForm } from "./campaign-form";

export const metadata: Metadata = { title: "Campanhas · Defesa Planetária" };

export default async function CampaignsAdmin() {
  const actor = await requireAdmin("planetary.manage");
  const db = getDb();
  const [list, templates] = await Promise.all([listCampaignsForAdmin(db, actor), listTemplates(db, actor)]);
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">Campanhas de busca por asteroides</h1>
        <PdNav />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-slate-600">
            <tr>
              <th scope="col" className="py-2 pr-3">
                Campanha
              </th>
              <th scope="col" className="py-2 pr-3">
                Realização
              </th>
              <th scope="col" className="py-2 pr-3">
                Status
              </th>
              <th scope="col" className="py-2 pr-3">
                Números públicos
              </th>
              <th scope="col" className="py-2">
                Inscrições pendentes
              </th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id} className="border-b">
                <td className="py-2 pr-3">
                  <Link href={`/admin/defesa-planetaria/campanhas/${c.id}`} className="link">
                    {c.title}
                  </Link>
                  {!c.published ? (
                    <span className="ml-2 rounded bg-slate-100 px-1.5 text-xs">não publicada</span>
                  ) : null}
                </td>
                <td className="py-2 pr-3">{formatPeriod(c.startsOn, c.endsOn)}</td>
                <td className="py-2 pr-3">
                  {CAMPAIGN_STATUS_LABELS[c.status]}
                  {c.statusOverride ? " (manual)" : ""}
                </td>
                <td className="py-2 pr-3">
                  {c.teamsCount} equipes · {c.participantsCount} participantes · {c.preliminaryCount} detecções
                </td>
                <td className="py-2">{c.pendingApplications}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="card space-y-3" aria-labelledby="nova">
        <h2 id="nova" className="text-lg font-semibold">
          Nova campanha
        </h2>
        <CampaignForm action={createCampaignAction} templates={templates} submitLabel="Criar campanha" />
      </section>
    </div>
  );
}
