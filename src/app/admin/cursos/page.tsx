import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/modules/accounts/session";
import { formatBRL } from "@/modules/affiliations";
import { formatDay, KIND_LABELS, listOfferingsForAdmin, OFFERING_STATUS_LABELS } from "@/modules/courses";
import { createOfferingAction } from "./actions";
import { OfferingForm } from "./offering-form";

export const metadata: Metadata = { title: "Cursos e eventos" };

export default async function CoursesAdminPage() {
  const actor = await requireAdmin("courses.manage");
  const list = await listOfferingsForAdmin(getDb(), actor);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Cursos e eventos</h1>
        <p className="text-slate-700">
          Ofertas gratuitas são publicadas pela equipe; pagas só depois de o superadministrador aprovar o preço. Preço
          aprovado não muda.
        </p>
      </div>
      <section aria-labelledby="lista" className="space-y-2">
        <h2 id="lista" className="text-lg font-semibold">
          Ofertas ({list.length})
        </h2>
        {list.length === 0 ? (
          <p className="card">Nenhum curso ou evento cadastrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="py-1 pr-3">Título</th>
                  <th className="py-1 pr-3">Início</th>
                  <th className="py-1 pr-3">Situação</th>
                  <th className="py-1 pr-3">Valor</th>
                  <th className="py-1 pr-3">Inscritos</th>
                  <th className="py-1">Certificados</th>
                </tr>
              </thead>
              <tbody>
                {list.map((o) => (
                  <tr key={o.id} className="border-b border-slate-100">
                    <td className="py-1 pr-3">
                      <Link href={`/admin/cursos/${o.id}`} className="link">
                        {o.title}
                      </Link>{" "}
                      <span className="text-slate-600">({KIND_LABELS[o.kind]})</span>
                    </td>
                    <td className="py-1 pr-3">{formatDay(o.startsAt)}</td>
                    <td className="py-1 pr-3">{OFFERING_STATUS_LABELS[o.status]}</td>
                    <td className="py-1 pr-3">{o.priceCents === 0 ? "Gratuito" : formatBRL(o.priceCents)}</td>
                    <td className="py-1 pr-3">
                      {o.confirmed}
                      {o.seats ? ` / ${o.seats}` : ""}
                      {o.pending ? ` (+${o.pending} aguardando pagamento)` : ""}
                    </td>
                    <td className="py-1">{o.certificates}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="card space-y-3" aria-labelledby="nova">
        <h2 id="nova" className="text-lg font-semibold">
          Nova oferta
        </h2>
        <OfferingForm action={createOfferingAction} submitLabel="Criar rascunho" />
      </section>
    </div>
  );
}
