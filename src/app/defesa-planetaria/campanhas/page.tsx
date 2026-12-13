import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { getCurrentActor } from "@/modules/accounts/session";
import { groupCampaigns, listPublishedCampaigns } from "@/modules/planetary-defense";
import { CampaignCardView, Panel, SectionTitle } from "../_components/ui";

export const metadata: Metadata = { title: "Campanhas" };
export const dynamic = "force-dynamic";

export default async function CampaignsPage() {
  const now = new Date();
  const [campaigns, actor] = await Promise.all([listPublishedCampaigns(getDb(), now), getCurrentActor()]);
  const g = groupCampaigns(campaigns, now);
  const loggedIn = Boolean(actor.userId);
  const block = (id: string, title: string, list: typeof campaigns, empty: string) => (
    <section aria-labelledby={id} className="space-y-4">
      <h2 id={id} className="text-xl font-semibold text-white">
        {title}
      </h2>
      {list.length === 0 ? (
        <Panel className="text-brand-100">{empty}</Panel>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((c) => (
            <CampaignCardView key={c.id} c={c} now={now} loggedIn={loggedIn} />
          ))}
        </div>
      )}
    </section>
  );
  return (
    <div className="space-y-10">
      <SectionTitle
        level={1}
        id="t"
        eyebrow="Centro de operações"
        title="Campanhas de busca por asteroides"
        icon="target"
      >
        <p>Acompanhe a campanha atual, as próximas e o histórico de todas as campanhas.</p>
      </SectionTitle>
      {block("atual", "Campanha atual", g.current, "Nenhuma campanha com inscrições abertas ou em andamento agora.")}
      {block("proximas", "Próximas campanhas", g.upcoming, "Nenhuma campanha anunciada.")}
      {block("historico", "Histórico", g.past, "Ainda não há campanhas concluídas.")}
    </div>
  );
}
