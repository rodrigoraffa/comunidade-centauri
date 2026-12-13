"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/modules/accounts/session";
import {
  addSession,
  cancelOffering,
  createOffering,
  deleteDraftOffering,
  finishOffering,
  issueCertificates,
  publishOffering,
  recordAttendance,
  removeSession,
  reviewOfferingPrice,
  revokeCertificate,
  updateOffering,
  type OfferingInput,
} from "@/modules/courses";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

function readOffering(fd: FormData): OfferingInput {
  return {
    kind: str(fd, "kind") as "course",
    title: str(fd, "title"),
    slug: str(fd, "slug"),
    summary: str(fd, "summary"),
    description: str(fd, "description"),
    format: str(fd, "format") as "online",
    location: str(fd, "location"),
    startsAt: str(fd, "startsAt"),
    endsAt: str(fd, "endsAt"),
    workloadHours: str(fd, "workloadHours") as unknown as number,
    seats: str(fd, "seats"),
    registrationClosesAt: str(fd, "registrationClosesAt"),
    price: str(fd, "price"),
    affiliatePrice: str(fd, "affiliatePrice"),
    externalUrl: str(fd, "externalUrl"),
    certificate: fd.get("certificate") === "on",
    exclusive: fd.get("exclusive") === "on",
    minAttendancePct: (str(fd, "minAttendancePct") || "75") as unknown as number,
  };
}

function done(id: string | null, message: string): FormState {
  revalidatePath("/admin/cursos");
  if (id) revalidatePath(`/admin/cursos/${id}`);
  revalidatePath("/cursos");
  return { status: "success", message };
}

export async function createOfferingAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let id: string;
  try {
    const o = await createOffering(getDb(), await requireAdmin("courses.manage"), readOffering(fd));
    id = o.id;
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/admin/cursos/${id}`);
}

export async function updateOfferingAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await updateOffering(getDb(), await requireAdmin("courses.manage"), str(fd, "id"), readOffering(fd));
    return done(str(fd, "id"), "Alterações salvas.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function publishOfferingAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const r = await publishOffering(getDb(), await requireAdmin("courses.manage"), str(fd, "id"));
    return done(
      str(fd, "id"),
      r.status === "published" ? "Publicado." : "Enviado para aprovação do preço pelo superadministrador.",
    );
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function reviewOfferingAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const approve = str(fd, "approve") === "true";
    await reviewOfferingPrice(getDb(), await requireAdmin("courses.approve"), str(fd, "id"), approve);
    return done(str(fd, "id"), approve ? "Preço aprovado e publicado." : "Devolvido para rascunho.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function cancelOfferingAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await cancelOffering(getDb(), await requireAdmin("courses.manage"), {
      id: str(fd, "id"),
      reason: str(fd, "reason"),
    });
    return done(str(fd, "id"), "Cancelado. Os inscritos foram avisados.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function finishOfferingAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await finishOffering(getDb(), await requireAdmin("courses.manage"), str(fd, "id"));
    return done(str(fd, "id"), "Encerrado. Agora você pode emitir os certificados.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function deleteOfferingAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await deleteDraftOffering(getDb(), await requireAdmin("courses.manage"), str(fd, "id"));
  } catch (e) {
    return errorToFormState(e);
  }
  revalidatePath("/admin/cursos");
  redirect("/admin/cursos");
}

export async function addSessionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await addSession(getDb(), await requireAdmin("courses.manage"), {
      offeringId: str(fd, "offeringId"),
      title: str(fd, "title"),
      startsAt: str(fd, "startsAt"),
    });
    return done(str(fd, "offeringId"), "Encontro incluído.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function removeSessionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await removeSession(getDb(), await requireAdmin("courses.manage"), str(fd, "sessionId"));
    return done(str(fd, "offeringId"), "Encontro removido.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function attendanceAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const r = await recordAttendance(getDb(), await requireAdmin("courses.manage"), {
      sessionId: str(fd, "sessionId"),
      presentIds: fd.getAll("present").map(String),
    });
    return done(str(fd, "offeringId"), `Presença registrada: ${r.present} presentes, ${r.absent} ausentes.`);
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function issueCertificatesAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const r = await issueCertificates(getDb(), await requireAdmin("courses.manage"), str(fd, "id"));
    return done(
      str(fd, "id"),
      r.issued === 0 ? "Nenhum certificado novo a emitir." : `${r.issued} certificados emitidos.`,
    );
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function revokeCertificateAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await revokeCertificate(getDb(), await requireAdmin("courses.manage"), {
      certificateId: str(fd, "certificateId"),
      reason: str(fd, "reason"),
    });
    return done(str(fd, "offeringId"), "Certificado cancelado.");
  } catch (e) {
    return errorToFormState(e);
  }
}
