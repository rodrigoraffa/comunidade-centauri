"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { ValidationError } from "@/lib/errors";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/modules/accounts/session";
import { discardOrganizationLogo, MAX_LOGO_BYTES, storeOrganizationLogo } from "@/modules/organizations";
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
  setOfferingCover,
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
    const cover = await deleteDraftOffering(getDb(), await requireAdmin("courses.manage"), str(fd, "id"));
    await discardOrganizationLogo(getFileStorage("logos"), cover);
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

/** Capa 16:9 do curso ou evento (D-048): mesma conferência dos logos (tipo real, 1 MB, sem metadados). */
export async function offeringCoverAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("courses.manage");
    const id = str(fd, "id");
    const remove = str(fd, "remove") === "1";
    let path: string | null = null;
    if (!remove) {
      const file = fd.get("cover");
      if (!(file instanceof File) || file.size === 0)
        return { status: "error", message: "Escolha uma imagem.", fieldErrors: { cover: ["Escolha uma imagem."] } };
      const bytes =
        file.size > MAX_LOGO_BYTES ? new Uint8Array(MAX_LOGO_BYTES + 1) : new Uint8Array(await file.arrayBuffer());
      try {
        path = await storeOrganizationLogo({ storage: getFileStorage("logos"), bytes });
      } catch (e) {
        // A conferência é a mesma dos logos; a mensagem fala de "imagem" e aparece no campo da capa.
        if (e instanceof ValidationError) {
          const reasons = (e.fieldErrors.logo ?? []).map((r) =>
            r.replace("O arquivo do logo", "A imagem").replace(/O logo/g, "A imagem"),
          );
          throw new ValidationError({ cover: reasons });
        }
        throw e;
      }
    }
    let old: string | null;
    try {
      old = await setOfferingCover(getDb(), actor, id, path);
    } catch (e) {
      await discardOrganizationLogo(getFileStorage("logos"), path);
      throw e;
    }
    await discardOrganizationLogo(getFileStorage("logos"), old);
    return done(id, remove ? "Capa removida." : "Capa atualizada.");
  } catch (e) {
    return errorToFormState(e);
  }
}
