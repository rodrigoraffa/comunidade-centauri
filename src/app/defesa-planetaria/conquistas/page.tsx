import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { achievementGallery } from "@/modules/planetary-defense";
import { Badge } from "../_components/badge";
import { SectionTitle } from "../_components/ui";

export const metadata: Metadata = { title: "Conquistas" };
export const dynamic = "force-dynamic";

export default async function AchievementsPage() {
  const actor = await requireUser("/defesa-planetaria/conquistas");
  const gallery = await achievementGallery(getDb(), actor.userId);
  const unlocked = gallery.filter((a) => a.unlockedAt).length;
  return (
    <div className="space-y-8">
      <SectionTitle level={1} id="t" eyebrow="Gamificação" title="Galeria de medalhas" icon="medal">
        <p>
          Você desbloqueou {unlocked} de {gallery.length} conquistas. Elas reconhecem sua participação na comunidade e
          não são certificações da NASA nem da IASC.
        </p>
      </SectionTitle>
      <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {gallery.map((a) => (
          <li key={a.id}>
            <Badge name={a.name} description={a.description} icon={a.icon} unlockedAt={a.unlockedAt} />
          </li>
        ))}
      </ul>
    </div>
  );
}
