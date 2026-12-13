import type { Metadata } from "next";
import { ActionForm, Checkbox, Field, Hidden, ImageField, Select } from "@/components/form";
import { InlineAction } from "@/components/inline-action";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { LOGO_ACCEPT, MAX_LOGO_BYTES } from "@/modules/organizations";
import { imageUrl, listPlatformsForAdmin, listVideosForAdmin, listXpRules } from "@/modules/planetary-defense";
import {
  deletePlatformAction,
  deleteVideoAction,
  platformLogoAction,
  savePlatformAction,
  saveVideoAction,
} from "../actions";
import { PdNav } from "../_nav";

export const metadata: Metadata = { title: "Vídeos e plataformas · Defesa Planetária" };

export default async function ContentAdmin() {
  const actor = await requireAdmin("planetary.manage");
  const db = getDb();
  const [videos, platforms, rules] = await Promise.all([
    listVideosForAdmin(db, actor),
    listPlatformsForAdmin(db, actor),
    listXpRules(db),
  ]);
  const ruleOptions = [
    { value: "", label: "Sem XP" },
    ...rules.map((r) => ({ value: r.key, label: `${r.label} (${r.points} XP)` })),
  ];
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="text-2xl font-bold">Central de Treinamento e Estação de Análise</h1>
        <PdNav />
      </div>

      <section className="space-y-3" aria-labelledby="videos">
        <h2 id="videos" className="text-lg font-semibold">
          Vídeos de treinamento ({videos.length})
        </h2>
        <ul className="space-y-3">
          {videos.map((v) => (
            <li key={v.id} className="card space-y-2">
              <p className="font-semibold">
                {v.title}{" "}
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-normal">
                  {v.published ? "publicado" : "oculto"} · ordem {v.position} ·{" "}
                  {v.youtubeId ? `YouTube ${v.youtubeId}` : "sem vídeo"}
                </span>
              </p>
              <details>
                <summary className="cursor-pointer text-sm underline underline-offset-2">Editar</summary>
                <div className="mt-3">
                  <VideoForm values={v} ruleOptions={ruleOptions} />
                </div>
              </details>
              <InlineAction action={deleteVideoAction} fields={{ id: v.id }} label="Apagar" variant="danger" />
            </li>
          ))}
        </ul>
        <details className="card">
          <summary className="cursor-pointer font-semibold">Adicionar vídeo</summary>
          <div className="mt-3">
            <VideoForm ruleOptions={ruleOptions} />
          </div>
        </details>
      </section>

      <section className="space-y-3" aria-labelledby="plataformas">
        <h2 id="plataformas" className="text-lg font-semibold">
          Plataformas da Estação de Análise ({platforms.length})
        </h2>
        <p className="text-sm text-slate-700">
          Preencha o nome, a finalidade, as orientações e o endereço de cada plataforma usada nas campanhas. Sem
          endereço, o card mostra “Em configuração”. Os links abrem em nova aba.
        </p>
        <ul className="space-y-3">
          {platforms.map((p) => {
            const logo = imageUrl(p.logoPath);
            return (
              <li key={p.id} className="card space-y-3">
                <p className="font-semibold">
                  {p.name}{" "}
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-normal">
                    {p.published ? "publicada" : "oculta"} · {p.url ?? "sem endereço"}
                  </span>
                </p>
                <details>
                  <summary className="cursor-pointer text-sm underline underline-offset-2">Editar</summary>
                  <div className="mt-3 space-y-4">
                    <PlatformForm values={p} />
                    <div className="space-y-2 border-t pt-3">
                      {logo ? (
                        // eslint-disable-next-line @next/next/no-img-element -- prévia do logo atual
                        <img src={logo} alt="" className="h-16 w-16 rounded border object-contain" />
                      ) : null}
                      <ActionForm action={platformLogoAction} submitLabel="Enviar logo">
                        <Hidden values={{ id: p.id }} />
                        <ImageField
                          name="logo"
                          label="Logotipo ou imagem"
                          accept={LOGO_ACCEPT}
                          maxBytes={MAX_LOGO_BYTES}
                          hint="PNG, JPEG ou WebP, até 1 MB."
                        />
                      </ActionForm>
                      {logo ? (
                        <InlineAction
                          action={platformLogoAction}
                          fields={{ id: p.id, remove: "1" }}
                          label="Remover logo"
                          variant="danger"
                        />
                      ) : null}
                    </div>
                  </div>
                </details>
                <InlineAction
                  action={deletePlatformAction}
                  fields={{ id: p.id }}
                  label="Apagar plataforma"
                  variant="danger"
                />
              </li>
            );
          })}
        </ul>
        <details className="card">
          <summary className="cursor-pointer font-semibold">Adicionar plataforma</summary>
          <div className="mt-3">
            <PlatformForm />
          </div>
        </details>
      </section>
    </div>
  );
}

function VideoForm({
  values,
  ruleOptions,
}: {
  values?: {
    id: string;
    title: string;
    description: string;
    youtubeId: string | null;
    position: number;
    published: boolean;
    xpRuleKey: string | null;
  };
  ruleOptions: { value: string; label: string }[];
}) {
  return (
    <ActionForm action={saveVideoAction} submitLabel={values ? "Salvar vídeo" : "Adicionar vídeo"}>
      <Hidden values={{ id: values?.id ?? "" }} />
      <Field name="title" label="Título do vídeo" defaultValue={values?.title} maxLength={200} />
      <Field name="description" label="Descrição" type="textarea" defaultValue={values?.description} maxLength={3000} />
      <Field
        name="youtube"
        label="URL ou ID do YouTube"
        defaultValue={values?.youtubeId ? `https://www.youtube.com/watch?v=${values.youtubeId}` : ""}
        hint="Cole o endereço do vídeo (youtube.com ou youtu.be). Vazio: o card mostra “Vídeo em preparação”."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          name="position"
          label="Ordem de exibição"
          defaultValue={String(values?.position ?? 0)}
          inputMode="numeric"
        />
        <Select
          name="xpRuleKey"
          label="XP ao concluir"
          options={ruleOptions}
          defaultValue={values?.xpRuleKey ?? ""}
          hint="Só pontua sozinho se a regra não exigir validação."
        />
      </div>
      <Checkbox name="published" defaultChecked={values?.published ?? true}>
        Publicado
      </Checkbox>
    </ActionForm>
  );
}

function PlatformForm({
  values,
}: {
  values?: {
    id: string;
    name: string;
    purpose: string;
    instructions: string;
    url: string | null;
    position: number;
    published: boolean;
  };
}) {
  return (
    <ActionForm action={savePlatformAction} submitLabel={values ? "Salvar plataforma" : "Adicionar plataforma"}>
      <Hidden values={{ id: values?.id ?? "" }} />
      <Field name="name" label="Nome da plataforma" defaultValue={values?.name} maxLength={120} />
      <Field name="purpose" label="Finalidade" type="textarea" defaultValue={values?.purpose} maxLength={2000} />
      <Field
        name="instructions"
        label="Orientações de utilização"
        type="textarea"
        defaultValue={values?.instructions}
        maxLength={5000}
      />
      <Field name="url" label="Endereço (URL)" defaultValue={values?.url ?? ""} hint="Só https://." />
      <Field name="position" label="Ordem" defaultValue={String(values?.position ?? 0)} inputMode="numeric" />
      <Checkbox name="published" defaultChecked={values?.published ?? true}>
        Publicada
      </Checkbox>
    </ActionForm>
  );
}
