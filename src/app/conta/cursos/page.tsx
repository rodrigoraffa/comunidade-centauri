import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/modules/accounts/session";
import { formatDay, KIND_LABELS, myRegistrations, REGISTRATION_STATUS_LABELS } from "@/modules/courses";

export const metadata: Metadata = { title: "Meus cursos e eventos", robots: { index: false } };

export default async function MyCoursesPage() {
  const actor = await requireUser("/conta/cursos");
  const list = await myRegistrations(getDb(), actor);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Meus cursos e eventos</h1>
      {list.length === 0 ? (
        <p className="card">
          Você ainda não se inscreveu.{" "}
          <Link href="/cursos" className="link">
            Veja os cursos e eventos
          </Link>
          .
        </p>
      ) : (
        <ul className="space-y-2">
          {list.map((r) => (
            <li key={r.id} className="card space-y-1">
              <p className="text-sm text-slate-600">
                {KIND_LABELS[r.offering.kind]} · {formatDay(r.offering.startsAt)}
              </p>
              <Link href={`/cursos/${r.offering.slug}`} className="link font-semibold">
                {r.offering.title}
              </Link>
              <p className="text-sm">
                Inscrição: {REGISTRATION_STATUS_LABELS[r.status]}
                {r.offering.status === "finished" ? " · atividade encerrada" : ""}
                {r.offering.status === "cancelled" ? " · atividade cancelada" : ""}
              </p>
              {r.certificateCode && !r.certificateRevoked ? (
                <p className="text-sm">
                  Certificado {r.certificateCode}:{" "}
                  <a href={`/certificados/${r.certificateCode}/pdf`} className="link">
                    baixar PDF
                  </a>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
