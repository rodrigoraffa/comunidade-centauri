import type { Metadata } from "next";
import { ActionForm, Checkbox, Field, ImageField } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { LOGO_ACCEPT, MAX_LOGO_BYTES } from "@/modules/organizations";
import { adminOverview, getSettings, imageUrl } from "@/modules/planetary-defense";
import { removePartnerLogoAction, saveSettingsAction, setPartnerLogoAction } from "./actions";
import { PdNav } from "./_nav";

export const metadata: Metadata = { title: "Defesa Planetária" };

export default async function PlanetaryDefenseAdmin() {
  const actor = await requireAdmin("planetary.manage");
  const db = getDb();
  const [s, o] = await Promise.all([getSettings(db), adminOverview(db, actor)]);
  const logo = imageUrl(s.partnerLogoPath) ?? "/defesa-planetaria/iasc-logo.webp";
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">Defesa Planetária</h1>
        <p className="text-slate-700">
          Campanhas de busca por asteroides, treinamento, biblioteca, gamificação e certificados. Tudo o que aparece na
          área pública é editado aqui, sem mexer no código. Toda alteração fica na auditoria.
        </p>
        <PdNav />
      </div>

      <section aria-labelledby="pendencias" className="grid gap-3 sm:grid-cols-3">
        <h2 id="pendencias" className="sr-only">
          Pendências
        </h2>
        <div className="card">
          <p className="text-3xl font-bold">{o.pendingApplications}</p>
          <p className="text-sm text-slate-700">inscrições aguardando análise</p>
        </div>
        <div className="card">
          <p className="text-3xl font-bold">{o.pendingActivities}</p>
          <p className="text-sm text-slate-700">atividades aguardando validação</p>
        </div>
        <div className="card">
          <p className="text-3xl font-bold">{o.unvalidatedDetections}</p>
          <p className="text-sm text-slate-700">detecções sem validação da coordenação</p>
        </div>
      </section>

      <section className="card space-y-3" aria-labelledby="textos">
        <h2 id="textos" className="text-lg font-semibold">
          Textos institucionais e ranking
        </h2>
        <ActionForm action={saveSettingsAction} submitLabel="Salvar textos">
          <Field name="title" label="Título" defaultValue={s.title} maxLength={80} />
          <Field name="heroSubtitle" label="Subtítulo da apresentação" defaultValue={s.heroSubtitle} maxLength={300} />
          <Field name="tagline" label="Frase de apoio" defaultValue={s.tagline} maxLength={300} />
          <Field
            name="description"
            label="Descrição institucional"
            type="textarea"
            defaultValue={s.description}
            maxLength={5000}
            hint="Deixe uma linha em branco entre os parágrafos."
          />
          <Field name="highlight" label="Frase de destaque" defaultValue={s.highlight} maxLength={200} />
          <Field
            name="partnershipTitle"
            label="Parceria (linha principal)"
            defaultValue={s.partnershipTitle}
            maxLength={200}
          />
          <Field
            name="partnershipSubtitle"
            label="Parceria (linha de baixo)"
            defaultValue={s.partnershipSubtitle}
            maxLength={200}
          />
          <Field
            name="howToParticipate"
            label="Como participar"
            type="textarea"
            defaultValue={s.howToParticipate}
            maxLength={5000}
          />
          <Field name="partnerLogoAlt" label="Texto alternativo do logo do parceiro" defaultValue={s.partnerLogoAlt} />
          <Checkbox name="rankingEnabled" defaultChecked={s.rankingEnabled}>
            Mostrar o ranking de participação aos participantes (individual e por equipes; menores aparecem como
            “Participante reservado”).
          </Checkbox>
        </ActionForm>
      </section>

      <section className="card space-y-3" aria-labelledby="logo">
        <h2 id="logo" className="text-lg font-semibold">
          Logo do parceiro (IASC)
        </h2>
        <p className="text-sm text-slate-700">
          Sem imagem enviada, a página usa o logo da IASC enviado pelo Rodrigo em 13/12/2026. Confira as regras de uso
          da marca da IASC antes de trocar.
        </p>
        <div className="inline-block rounded-md bg-black p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- prévia do logo atual */}
          <img src={logo} alt={s.partnerLogoAlt} className="h-12 w-auto" />
        </div>
        <ActionForm action={setPartnerLogoAction} submitLabel="Enviar logo">
          <ImageField
            name="logo"
            label="Nova imagem"
            accept={LOGO_ACCEPT}
            maxBytes={MAX_LOGO_BYTES}
            hint="PNG, JPEG ou WebP, até 1 MB. Fundo escuro ou transparente fica melhor."
          />
        </ActionForm>
        {s.partnerLogoPath ? (
          <InlineAction action={removePartnerLogoAction} fields={{}} label="Voltar ao logo padrão" variant="danger" />
        ) : null}
      </section>
    </div>
  );
}
