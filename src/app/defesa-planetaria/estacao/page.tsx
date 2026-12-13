import type { Metadata } from "next";
import Image from "next/image";
import { Icon } from "@/components/icons";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { imageUrl, listPublishedPlatforms } from "@/modules/planetary-defense";
import { Panel, SectionTitle } from "../_components/ui";

export const metadata: Metadata = { title: "Estação de Análise" };
export const dynamic = "force-dynamic";

export default async function StationPage() {
  await requireUser("/defesa-planetaria/estacao");
  const platforms = await listPublishedPlatforms(getDb());
  return (
    <div className="space-y-8">
      <SectionTitle level={1} id="t" eyebrow="Operações" title="Estação de Análise" icon="radar">
        <p>
          As plataformas usadas nas campanhas de busca por asteroides. Os links abrem em nova aba, no site de cada
          plataforma.
        </p>
      </SectionTitle>
      <div className="grid gap-6 md:grid-cols-2">
        {platforms.map((p) => {
          const logo = imageUrl(p.logoPath);
          return (
            <Panel key={p.id} className="flex flex-col gap-4">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-white">
                  {logo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- imagem do painel, servida pelo servidor
                    <img src={logo} alt="" className="h-full w-full object-contain" />
                  ) : (
                    <Icon name="radar" className="h-8 w-8 text-brand-700" />
                  )}
                </div>
                <div>
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 rounded-full ${p.url ? "bg-emerald-400" : "bg-slate-500"}`}
                    />
                    <span className={p.url ? "text-emerald-300" : "text-brand-200"}>
                      {p.url ? "Disponível" : "Em configuração"}
                    </span>
                  </span>
                  <h2 className="text-xl font-semibold text-white">{p.name}</h2>
                </div>
              </div>
              {p.purpose ? <p className="text-brand-100">{p.purpose}</p> : null}
              {p.instructions ? (
                <div>
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-star-400">Como usar</h3>
                  <p className="mt-1 whitespace-pre-line text-sm text-brand-100">{p.instructions}</p>
                </div>
              ) : null}
              <div className="mt-auto">
                {p.url ? (
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-md bg-star-400 px-4 py-2.5 font-semibold uppercase tracking-wide text-brand-900 hover:bg-star-500"
                  >
                    Acessar plataforma <Icon name="external" className="h-4 w-4" />
                    <span className="sr-only">(abre em nova aba)</span>
                  </a>
                ) : (
                  <p className="text-sm text-brand-200">O endereço desta plataforma ainda não foi configurado.</p>
                )}
              </div>
            </Panel>
          );
        })}
      </div>
      {platforms.length === 0 ? <Panel className="text-brand-100">Nenhuma plataforma publicada.</Panel> : null}
      <figure className="flex flex-col items-center gap-2">
        <Image
          src="/defesa-planetaria/astrometrica.webp"
          alt="Tela de um software de astrometria com quatro imagens do mesmo campo do céu"
          width={500}
          height={406}
          className="h-auto w-full max-w-md rounded-lg border border-white/10"
        />
        <figcaption className="text-xs text-brand-200">
          Exemplo de análise de imagens em software de astrometria.
        </figcaption>
      </figure>
    </div>
  );
}
