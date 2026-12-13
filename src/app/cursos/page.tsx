import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { formatBRL } from "@/modules/affiliations";
import { FORMAT_LABELS, formatDateTime, KIND_LABELS, listPublishedOfferings } from "@/modules/courses";

export const metadata: Metadata = {
  title: "Cursos e eventos",
  description: "Cursos, oficinas e eventos da Comunidade Centauri, com certificado validável.",
};
export const dynamic = "force-dynamic";

const FILTERS = [
  { value: "", label: "Todos" },
  { value: "curso", label: "Cursos" },
  { value: "evento", label: "Eventos" },
] as const;

export default async function CoursesPage({ searchParams }: PageProps<"/cursos">) {
  const sp = await searchParams;
  const tipo = sp.tipo === "curso" ? "course" : sp.tipo === "evento" ? "event" : undefined;
  const list = await listPublishedOfferings(getDb(), { kind: tipo });
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">Cursos e eventos</h1>
        <p className="text-slate-700">
          Formação para professores e participantes de clubes, oficinas e eventos de observação. Filiados podem ter
          condições especiais. Recebeu um certificado?{" "}
          <Link href="/certificados" className="link">
            Valide aqui
          </Link>
          .
        </p>
        <nav aria-label="Filtrar por tipo" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const active = (sp.tipo ?? "") === f.value;
            return (
              <Link
                key={f.value}
                href={f.value ? `/cursos?tipo=${f.value}` : "/cursos"}
                aria-current={active ? "page" : undefined}
                className={active ? "btn-primary px-3 py-1.5" : "btn-secondary px-3 py-1.5"}
              >
                {f.label}
              </Link>
            );
          })}
        </nav>
      </header>
      {list.length === 0 ? (
        <p className="card">Nenhuma inscrição aberta no momento. Volte em breve.</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {list.map((o) => (
            <li key={o.id} className="card space-y-2">
              {o.coverPath ? (
                <Link href={`/cursos/${o.slug}`} tabIndex={-1} aria-hidden="true">
                  {/* eslint-disable-next-line @next/next/no-img-element -- imagem privada servida pela rota do curso */}
                  <img
                    src={`/cursos/${o.slug}/capa?v=${encodeURIComponent(o.coverPath)}`}
                    alt=""
                    loading="lazy"
                    className="aspect-video w-full rounded-md object-cover"
                  />
                </Link>
              ) : null}
              <p className="text-sm text-slate-600">
                {KIND_LABELS[o.kind]} · {FORMAT_LABELS[o.format]}
                {o.workloadHours > 0 ? ` · ${o.workloadHours} h` : ""}
                {o.certificate ? " · com certificado" : ""}
                {o.audience === "supporters" ? " · exclusivo para Membros Apoiadores" : ""}
              </p>
              <h2 className="text-lg font-semibold">
                <Link href={`/cursos/${o.slug}`} className="link">
                  {o.title}
                </Link>
              </h2>
              <p>{o.summary}</p>
              <p className="text-sm">
                <strong>{formatDateTime(o.startsAt)}</strong>
                {o.location ? ` · ${o.location}` : ""}
              </p>
              <p className="text-sm">
                {o.priceCents > 0
                  ? formatBRL(o.priceCents)
                  : o.externalUrl
                    ? "Valor na página de inscrição"
                    : "Gratuito"}
                {o.affiliatePriceCents !== null
                  ? ` · filiados: ${o.affiliatePriceCents === 0 ? "gratuito" : formatBRL(o.affiliatePriceCents)}`
                  : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
