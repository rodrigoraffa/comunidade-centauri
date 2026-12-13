"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/modules/accounts/session";
import { discardOrganizationLogo, MAX_LOGO_BYTES, storeOrganizationLogo } from "@/modules/organizations";
import {
  addMilestone,
  addParticipant,
  adjustXp,
  confirmResourceUpload,
  decideActivity,
  deleteCampaign,
  deleteCategory,
  deleteDetection,
  deletePlatform,
  deleteResource,
  deleteTeam,
  deleteVideo,
  getSettings,
  issueCertificate,
  issueCertificatesForCampaign,
  markParticipant,
  prepareResourceUpload,
  registerActivity,
  removeMilestone,
  revokeCertificate,
  saveAchievement,
  saveCampaign,
  saveCategory,
  saveDetection,
  savePlatform,
  saveResource,
  saveSettings,
  saveTeam,
  saveTemplate,
  saveVideo,
  saveXpRule,
  setManualAchievement,
  setPartnerLogoPath,
  setPlatformLogo,
  setResourceCover,
  updateParticipant,
  validateAllActive,
  validateDetection,
} from "@/modules/planetary-defense";

/**
 * Ações do painel da Defesa Planetária (D-046). Cada uma passa pela guarda do
 * painel (permissão `planetary.manage` + 2FA) e o serviço confere de novo.
 */

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const on = (fd: FormData, k: string) => fd.get(k) === "on";
const guard = () => requireAdmin("planetary.manage");

function done(message: string, ...paths: string[]): FormState {
  revalidatePath("/defesa-planetaria", "layout");
  revalidatePath("/admin/defesa-planetaria", "layout");
  for (const p of paths) revalidatePath(p);
  return { status: "success", message };
}

async function run(fn: () => Promise<string>): Promise<FormState> {
  try {
    return done(await fn());
  } catch (e) {
    return errorToFormState(e);
  }
}

/** Imagem do campo `field` (logo ou capa), conferida e guardada no bucket `logos`. */
async function imageFrom(fd: FormData, field: string): Promise<string | null> {
  const file = fd.get(field);
  if (!(file instanceof File) || file.size === 0) return null;
  const bytes =
    file.size > MAX_LOGO_BYTES ? new Uint8Array(MAX_LOGO_BYTES + 1) : new Uint8Array(await file.arrayBuffer());
  return storeOrganizationLogo({ storage: getFileStorage("logos"), bytes });
}

const noImage = (field: string): FormState => ({
  status: "error",
  message: "Escolha uma imagem.",
  fieldErrors: { [field]: ["Escolha uma imagem."] },
});

// ---------------------------------------------------------------------------
// Configurações
// ---------------------------------------------------------------------------

export async function saveSettingsAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await saveSettings(getDb(), await guard(), {
      title: str(fd, "title"),
      tagline: str(fd, "tagline"),
      heroSubtitle: str(fd, "heroSubtitle"),
      description: str(fd, "description"),
      highlight: str(fd, "highlight"),
      partnershipTitle: str(fd, "partnershipTitle"),
      partnershipSubtitle: str(fd, "partnershipSubtitle"),
      howToParticipate: str(fd, "howToParticipate"),
      partnerLogoAlt: str(fd, "partnerLogoAlt"),
      rankingEnabled: on(fd, "rankingEnabled"),
    });
    return "Textos e configurações salvos.";
  });
}

export async function setPartnerLogoAction(_p: FormState, fd: FormData) {
  try {
    const actor = await guard();
    const path = await imageFrom(fd, "logo");
    if (!path) return noImage("logo");
    const old = await setPartnerLogoPath(getDb(), actor, path);
    await discardOrganizationLogo(getFileStorage("logos"), old);
    return done("Logo do parceiro atualizado.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function removePartnerLogoAction() {
  return run(async () => {
    const actor = await guard();
    const before = await getSettings(getDb());
    await setPartnerLogoPath(getDb(), actor, null);
    await discardOrganizationLogo(getFileStorage("logos"), before.partnerLogoPath);
    return "Voltou ao logo padrão.";
  });
}

// ---------------------------------------------------------------------------
// Campanhas
// ---------------------------------------------------------------------------

function campaignInput(fd: FormData) {
  return {
    slug: str(fd, "slug"),
    number: str(fd, "number"),
    year: str(fd, "year"),
    title: str(fd, "title"),
    summary: str(fd, "summary"),
    about: str(fd, "about"),
    registrationStartsOn: str(fd, "registrationStartsOn"),
    registrationEndsOn: str(fd, "registrationEndsOn"),
    startsOn: str(fd, "startsOn"),
    endsOn: str(fd, "endsOn"),
    statusOverride: str(fd, "statusOverride") as never,
    registrationMode: str(fd, "registrationMode") as never,
    registrationUrl: str(fd, "registrationUrl"),
    participationInfo: str(fd, "participationInfo"),
    publicTeamsCount: str(fd, "publicTeamsCount"),
    publicParticipantsCount: str(fd, "publicParticipantsCount"),
    preliminaryDetectionsCount: str(fd, "preliminaryDetectionsCount"),
    provisionalDetectionsCount: str(fd, "provisionalDetectionsCount"),
    resultsSummary: str(fd, "resultsSummary"),
    certificatesInfo: str(fd, "certificatesInfo"),
    workloadHours: str(fd, "workloadHours"),
    certificateTemplateId: str(fd, "certificateTemplateId"),
    published: on(fd, "published"),
  };
}

export async function createCampaignAction(_p: FormState, fd: FormData): Promise<FormState> {
  let id: string;
  try {
    id = await saveCampaign(getDb(), await guard(), null, campaignInput(fd));
    done("Campanha criada.");
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/admin/defesa-planetaria/campanhas/${id}`);
}

export async function updateCampaignAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await saveCampaign(getDb(), await guard(), str(fd, "id"), campaignInput(fd));
    return "Campanha salva.";
  });
}

export async function deleteCampaignAction(_p: FormState, fd: FormData): Promise<FormState> {
  try {
    await deleteCampaign(getDb(), await guard(), str(fd, "id"));
    done("Campanha apagada.");
  } catch (e) {
    return errorToFormState(e);
  }
  redirect("/admin/defesa-planetaria/campanhas");
}

export async function addMilestoneAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await addMilestone(getDb(), await guard(), {
      campaignId: str(fd, "campaignId"),
      startsOn: str(fd, "startsOn"),
      endsOn: str(fd, "endsOn"),
      title: str(fd, "title"),
      description: str(fd, "description"),
    });
    return "Etapa adicionada.";
  });
}

export async function removeMilestoneAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await removeMilestone(getDb(), await guard(), str(fd, "id"));
    return "Etapa removida.";
  });
}

export async function saveTeamAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const id = str(fd, "id") || null;
    await saveTeam(getDb(), await guard(), id, {
      campaignId: str(fd, "campaignId"),
      name: str(fd, "name"),
      institution: str(fd, "institution"),
      city: str(fd, "city"),
      organizationSlug: str(fd, "organizationSlug"),
    });
    return id ? "Equipe salva." : "Equipe cadastrada.";
  });
}

export async function deleteTeamAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await deleteTeam(getDb(), await guard(), str(fd, "id"));
    return "Equipe apagada.";
  });
}

export async function addParticipantAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await addParticipant(getDb(), await guard(), {
      campaignId: str(fd, "campaignId"),
      fullName: str(fd, "fullName"),
      email: str(fd, "email"),
      teamId: str(fd, "teamId"),
    });
    return "Participante cadastrado.";
  });
}

export async function updateParticipantAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await updateParticipant(getDb(), await guard(), {
      id: str(fd, "id"),
      fullName: str(fd, "fullName"),
      teamId: str(fd, "teamId"),
      status: str(fd, "status") as never,
      coordinationNotes: str(fd, "coordinationNotes"),
    });
    return "Participante atualizado.";
  });
}

export async function markParticipantAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const mark = str(fd, "mark") as "validated" | "completed" | "unvalidate";
    await markParticipant(getDb(), await guard(), { id: str(fd, "id"), mark });
    return mark === "validated"
      ? "Participação validada."
      : mark === "completed"
        ? "Conclusão registrada."
        : "Validação desfeita.";
  });
}

export async function validateAllAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const n = await validateAllActive(getDb(), await guard(), str(fd, "campaignId"));
    return n ? `${n} participação(ões) validada(s).` : "Nenhum participante ativo sem validação.";
  });
}

function detectionInput(fd: FormData) {
  return {
    campaignId: str(fd, "campaignId"),
    designation: str(fd, "designation"),
    observedOn: str(fd, "observedOn"),
    status: str(fd, "status") as never,
    teamId: str(fd, "teamId"),
    notes: str(fd, "notes"),
    participantIds: fd.getAll("participantIds").map(String),
  };
}

export async function saveDetectionAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const id = str(fd, "id") || null;
    await saveDetection(getDb(), await guard(), id, detectionInput(fd));
    return id ? "Detecção salva." : "Detecção registrada.";
  });
}

export async function validateDetectionAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await validateDetection(getDb(), await guard(), str(fd, "id"));
    return "Detecção validada pela coordenação; XP lançado para os creditados.";
  });
}

export async function deleteDetectionAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await deleteDetection(getDb(), await guard(), str(fd, "id"));
    return "Detecção apagada.";
  });
}

// ---------------------------------------------------------------------------
// Certificados
// ---------------------------------------------------------------------------

export async function issueCertificateAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const code = await issueCertificate(getDb(), await guard(), str(fd, "participantId"));
    return `Certificado emitido (${code}).`;
  });
}

export async function issueBatchAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const n = await issueCertificatesForCampaign(getDb(), await guard(), str(fd, "campaignId"));
    return n ? `${n} certificado(s) emitido(s).` : "Nenhum participante validado sem certificado.";
  });
}

export async function revokeCertificateAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await revokeCertificate(getDb(), await guard(), {
      certificateId: str(fd, "certificateId"),
      reason: str(fd, "reason"),
    });
    return "Certificado revogado.";
  });
}

export async function saveTemplateAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const id = str(fd, "id") || null;
    await saveTemplate(getDb(), await guard(), id, {
      name: str(fd, "name"),
      body: str(fd, "body"),
      signerName: str(fd, "signerName"),
      signerRole: str(fd, "signerRole"),
      showPartner: on(fd, "showPartner"),
      partnerLine: str(fd, "partnerLine"),
      isDefault: on(fd, "isDefault"),
    });
    return id ? "Modelo salvo." : "Modelo criado.";
  });
}

// ---------------------------------------------------------------------------
// Gamificação
// ---------------------------------------------------------------------------

export async function saveXpRuleAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await saveXpRule(getDb(), await guard(), str(fd, "key"), {
      label: str(fd, "label"),
      points: str(fd, "points"),
      requiresValidation: on(fd, "requiresValidation"),
      active: on(fd, "active"),
    });
    return "Regra salva.";
  });
}

export async function saveAchievementAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const id = str(fd, "id") || null;
    await saveAchievement(getDb(), await guard(), id, {
      key: str(fd, "key"),
      name: str(fd, "name"),
      description: str(fd, "description"),
      icon: str(fd, "icon") as never,
      criterion: str(fd, "criterion") as never,
      threshold: str(fd, "threshold"),
      position: str(fd, "position") || "0",
      active: on(fd, "active"),
    });
    return id ? "Conquista salva." : "Conquista criada.";
  });
}

export async function registerActivityAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await registerActivity(getDb(), await guard(), {
      participantId: str(fd, "participantId"),
      ruleKey: str(fd, "ruleKey"),
      description: str(fd, "description"),
      validateNow: on(fd, "validateNow"),
    });
    return "Atividade registrada.";
  });
}

export async function decideActivityAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const approve = str(fd, "approve") === "1";
    await decideActivity(getDb(), await guard(), { id: str(fd, "id"), approve });
    return approve ? "Atividade validada." : "Atividade não validada.";
  });
}

export async function adjustXpAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await adjustXp(getDb(), await guard(), {
      participantId: str(fd, "participantId"),
      points: str(fd, "points"),
      reason: str(fd, "reason"),
    });
    return "Ajuste lançado.";
  });
}

export async function manualAchievementAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const grant = str(fd, "grant") === "1";
    await setManualAchievement(getDb(), await guard(), {
      userId: str(fd, "userId"),
      achievementId: str(fd, "achievementId"),
      grant,
    });
    return grant ? "Conquista concedida." : "Conquista retirada.";
  });
}

// ---------------------------------------------------------------------------
// Conteúdo: vídeos, plataformas, biblioteca
// ---------------------------------------------------------------------------

export async function saveVideoAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const id = str(fd, "id") || null;
    await saveVideo(getDb(), await guard(), id, {
      title: str(fd, "title"),
      description: str(fd, "description"),
      youtube: str(fd, "youtube"),
      position: str(fd, "position") || "0",
      published: on(fd, "published"),
      xpRuleKey: str(fd, "xpRuleKey"),
    });
    return id ? "Vídeo salvo." : "Vídeo adicionado.";
  });
}

export async function deleteVideoAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await deleteVideo(getDb(), await guard(), str(fd, "id"));
    return "Vídeo apagado.";
  });
}

export async function savePlatformAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const id = str(fd, "id") || null;
    await savePlatform(getDb(), await guard(), id, {
      name: str(fd, "name"),
      purpose: str(fd, "purpose"),
      instructions: str(fd, "instructions"),
      url: str(fd, "url"),
      position: str(fd, "position") || "0",
      published: on(fd, "published"),
    });
    return id ? "Plataforma salva." : "Plataforma adicionada.";
  });
}

export async function platformLogoAction(_p: FormState, fd: FormData) {
  try {
    const actor = await guard();
    const remove = str(fd, "remove") === "1";
    const path = remove ? null : await imageFrom(fd, "logo");
    if (!remove && !path) return noImage("logo");
    const old = await setPlatformLogo(getDb(), actor, str(fd, "id"), path);
    await discardOrganizationLogo(getFileStorage("logos"), old);
    return done(remove ? "Logo removido." : "Logo atualizado.");
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function deletePlatformAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const old = await deletePlatform(getDb(), await guard(), str(fd, "id"));
    await discardOrganizationLogo(getFileStorage("logos"), old);
    return "Plataforma apagada.";
  });
}

export async function saveCategoryAction(_p: FormState, fd: FormData) {
  return run(async () => {
    const id = str(fd, "id") || null;
    await saveCategory(getDb(), await guard(), id, { name: str(fd, "name"), position: str(fd, "position") || "0" });
    return id ? "Categoria salva." : "Categoria criada.";
  });
}

export async function deleteCategoryAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await deleteCategory(getDb(), await guard(), str(fd, "id"));
    return "Categoria apagada.";
  });
}

function resourceInput(fd: FormData) {
  return {
    categoryId: str(fd, "categoryId"),
    campaignId: str(fd, "campaignId"),
    title: str(fd, "title"),
    description: str(fd, "description"),
    level: str(fd, "level") as never,
    kind: str(fd, "kind") as never,
    externalUrl: str(fd, "externalUrl"),
    published: on(fd, "published"),
    xpRuleKey: str(fd, "xpRuleKey"),
  };
}

export async function createResourceAction(_p: FormState, fd: FormData): Promise<FormState> {
  let id: string;
  try {
    id = await saveResource(getDb(), await guard(), null, resourceInput(fd));
    done("Material criado.");
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/admin/defesa-planetaria/biblioteca/${id}`);
}

export async function updateResourceAction(_p: FormState, fd: FormData) {
  return run(async () => {
    await saveResource(getDb(), await guard(), str(fd, "id"), resourceInput(fd));
    return "Material salvo.";
  });
}

export async function deleteResourceAction(_p: FormState, fd: FormData): Promise<FormState> {
  try {
    const gone = await deleteResource(getDb(), await guard(), str(fd, "id"));
    if (gone.filePath) await getFileStorage()?.remove([gone.filePath]);
    await discardOrganizationLogo(getFileStorage("logos"), gone.coverPath);
    done("Material apagado.");
  } catch (e) {
    return errorToFormState(e);
  }
  redirect("/admin/defesa-planetaria/biblioteca");
}

export async function resourceCoverAction(_p: FormState, fd: FormData) {
  try {
    const actor = await guard();
    const remove = str(fd, "remove") === "1";
    const path = remove ? null : await imageFrom(fd, "cover");
    if (!remove && !path) return noImage("cover");
    const old = await setResourceCover(getDb(), actor, str(fd, "id"), path);
    await discardOrganizationLogo(getFileStorage("logos"), old);
    return done(remove ? "Capa removida." : "Capa atualizada.");
  } catch (e) {
    return errorToFormState(e);
  }
}

type UploadStep = { ok: true; path: string; signedUrl: string } | { ok: false; message: string };

function storageOrFail() {
  const s = getFileStorage();
  if (!s) throw new DomainError("storage_unavailable", "Envio de arquivos indisponível neste ambiente.");
  return s;
}

/** Envio do arquivo do material, passo 1 (link assinado). */
export async function prepareResourceUploadAction(
  resourceId: string,
  fileName: string,
  size: number,
): Promise<UploadStep> {
  try {
    const r = await prepareResourceUpload(getDb(), storageOrFail(), await guard(), { resourceId, fileName, size });
    return { ok: true, path: r.path, signedUrl: r.signedUrl };
  } catch (e) {
    return { ok: false, message: errorToFormState(e).message ?? "Falha ao preparar o envio." };
  }
}

/** Passo 2: confere o conteúdo e troca o arquivo (o antigo é apagado). */
export async function confirmResourceUploadAction(
  resourceId: string,
  path: string,
  originalName: string,
): Promise<FormState> {
  try {
    const storage = storageOrFail();
    const old = await confirmResourceUpload(getDb(), storage, await guard(), { resourceId, path, originalName });
    if (old && old !== path)
      await storage.remove([old]).catch((e) => console.error("Falha ao apagar arquivo antigo", e));
    return done(`${originalName} enviado.`);
  } catch (e) {
    return errorToFormState(e);
  }
}
