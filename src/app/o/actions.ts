"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getFileStorage } from "@/adapters/storage/supabase";
import { getDb } from "@/lib/db";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { getCurrentActor, getSessionEmail } from "@/modules/accounts/session";
import { createPrivateForum, setForumAccess } from "@/modules/forums";
import {
  acceptInvitation,
  createClub,
  createIndependentGroup,
  createInvitation,
  leaveOrganization,
  MAX_LOGO_BYTES,
  removeMember,
  removeOrganizationLogo,
  requestMembership,
  requestSchool,
  reviewMembership,
  revokeInvitation,
  setMemberRole,
  setOrganizationLogo,
  updateOrganization,
  type LogoUpload,
} from "@/modules/organizations";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const opt = (fd: FormData, k: string) => str(fd, k) || undefined;

/** Arquivo do campo "logo", se a pessoa escolheu um. O conteúdo é conferido no módulo. */
async function logoFrom(fd: FormData): Promise<LogoUpload | undefined> {
  const file = fd.get("logo");
  if (!(file instanceof File) || file.size === 0) return undefined;
  // Arquivo grande demais nem é lido; a mensagem vem da verificação do módulo.
  const bytes =
    file.size > MAX_LOGO_BYTES ? new Uint8Array(MAX_LOGO_BYTES + 1) : new Uint8Array(await file.arrayBuffer());
  return { storage: getFileStorage("logos"), bytes };
}

export async function createGroupAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let slug: string;
  try {
    const org = await createIndependentGroup(
      getDb(),
      await getCurrentActor(),
      {
        name: str(fd, "name"),
        description: opt(fd, "description"),
        municipalityIbge: str(fd, "municipalityIbge"),
        area: opt(fd, "area"),
        type: str(fd, "type") as "independent_group",
      },
      await logoFrom(fd),
    );
    slug = org.slug;
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/o/${slug}`);
}

export async function requestSchoolAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let slug: string;
  try {
    const org = await requestSchool(getDb(), await getCurrentActor(), {
      name: str(fd, "name"),
      description: opt(fd, "description"),
      municipalityIbge: str(fd, "municipalityIbge"),
      inepCode: str(fd, "inepCode"),
    });
    slug = org.slug;
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/o/${slug}`);
}

export async function createClubAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let slug: string;
  try {
    const org = await createClub(getDb(), await getCurrentActor(), {
      schoolId: str(fd, "schoolId"),
      name: str(fd, "name"),
      description: opt(fd, "description"),
      area: opt(fd, "area"),
      type: str(fd, "type") as "club",
    });
    slug = org.slug;
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/o/${slug}`);
}

export async function updateOrganizationAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await updateOrganization(getDb(), await getCurrentActor(), {
      organizationId: str(fd, "organizationId"),
      name: str(fd, "name"),
      description: opt(fd, "description"),
      municipalityIbge: str(fd, "municipalityIbge"),
      area: opt(fd, "area"),
    });
    revalidatePath("/o", "layout");
    return { status: "success", message: "Dados salvos." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function setOrganizationLogoAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const logo = await logoFrom(fd);
    if (!logo)
      return { status: "error", message: "Escolha uma imagem.", fieldErrors: { logo: ["Escolha uma imagem."] } };
    await setOrganizationLogo(getDb(), await getCurrentActor(), str(fd, "organizationId"), logo);
    revalidatePath("/o", "layout");
    revalidatePath("/organizacoes");
    return { status: "success", message: "Logo atualizado." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function removeOrganizationLogoAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await removeOrganizationLogo(getDb(), getFileStorage("logos"), await getCurrentActor(), str(fd, "organizationId"));
    revalidatePath("/o", "layout");
    revalidatePath("/organizacoes");
    return { status: "success", message: "Logo removido." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function requestMembershipAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await requestMembership(getDb(), await getCurrentActor(), str(fd, "organizationId"));
    revalidatePath("/o", "layout");
    return { status: "success", message: "Pedido enviado. Os responsáveis vão analisar." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function leaveOrganizationAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await leaveOrganization(getDb(), await getCurrentActor(), str(fd, "organizationId"));
    revalidatePath("/o", "layout");
    return { status: "success", message: "Você saiu da organização." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function reviewMembershipAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const approve = str(fd, "approve") === "true";
    await reviewMembership(getDb(), await getCurrentActor(), { membershipId: str(fd, "membershipId"), approve });
    revalidatePath("/o", "layout");
    return { status: "success", message: approve ? "Pedido aprovado." : "Pedido recusado." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function setMemberRoleAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await setMemberRole(getDb(), await getCurrentActor(), {
      membershipId: str(fd, "membershipId"),
      role: str(fd, "role") as "member",
    });
    revalidatePath("/o", "layout");
    return { status: "success", message: "Papel alterado." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function removeMemberAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await removeMember(getDb(), await getCurrentActor(), {
      membershipId: str(fd, "membershipId"),
      reason: opt(fd, "reason"),
    });
    revalidatePath("/o", "layout");
    return { status: "success", message: "Participante removido." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export interface InviteState extends FormState {
  link?: string;
}

export async function createInvitationAction(_prev: InviteState, fd: FormData): Promise<InviteState> {
  try {
    const { path } = await createInvitation(getDb(), await getCurrentActor(), {
      organizationId: str(fd, "organizationId"),
      email: str(fd, "email"),
      role: str(fd, "role") as "member",
    });
    revalidatePath("/o", "layout");
    return {
      status: "success",
      message:
        "Convite criado. Copie o link e envie para a pessoa. Ele vale por 14 dias e só funciona com o e-mail convidado.",
      link: path,
    };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function revokeInvitationAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await revokeInvitation(getDb(), await getCurrentActor(), str(fd, "invitationId"));
    revalidatePath("/o", "layout");
    return { status: "success", message: "Convite cancelado." };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function acceptInvitationAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let slug: string;
  try {
    const result = await acceptInvitation(getDb(), await getCurrentActor(), str(fd, "token"), await getSessionEmail());
    slug = result.slug;
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/o/${slug}`);
}

export async function createPrivateForumAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let id: string;
  try {
    const forum = await createPrivateForum(getDb(), await getCurrentActor(), {
      organizationId: str(fd, "organizationId"),
      name: str(fd, "name"),
      description: opt(fd, "description"),
      access: str(fd, "access") as "organization",
    });
    id = forum.id;
  } catch (e) {
    return errorToFormState(e);
  }
  redirect(`/forum/${id}`);
}

export async function setForumAccessAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const allow = str(fd, "allow") === "true";
    await setForumAccess(getDb(), await getCurrentActor(), {
      forumId: str(fd, "forumId"),
      userId: str(fd, "userId"),
      allow,
    });
    revalidatePath("/o", "layout");
    return { status: "success", message: allow ? "Acesso liberado." : "Acesso retirado." };
  } catch (e) {
    return errorToFormState(e);
  }
}
