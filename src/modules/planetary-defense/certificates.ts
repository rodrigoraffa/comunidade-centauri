import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import {
  asteroidCampaigns,
  asteroidCertificates,
  asteroidCertificateTemplates,
  asteroidParticipants,
  asteroidTeams,
  certificates as courseCertificates,
} from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { generateValidationCode, normalizeCode } from "@/modules/courses";
import { notify } from "@/modules/notifications";
import { authorize, can, type Actor } from "@/modules/permissions";
import { formatPeriod } from "./rules";

/**
 * Certificados de participação (D-046). Só para participação ativa validada pela
 * coordenação; nunca automáticos pelo cadastro. Os dados ficam congelados na
 * emissão e o código usa o mesmo formato dos certificados de cursos, conferido
 * na mesma página pública /certificados.
 */

const uuid = z.uuid("Registro não encontrado.");

// ---------------------------------------------------------------------------
// Modelos
// ---------------------------------------------------------------------------

export async function listTemplates(db: Db, actor: Actor) {
  authorize(actor, "planetary.manage");
  return db
    .select()
    .from(asteroidCertificateTemplates)
    .orderBy(desc(asteroidCertificateTemplates.isDefault), asc(asteroidCertificateTemplates.name));
}

const templateSchema = z.object({
  name: z.string().trim().min(3, "Nome muito curto.").max(120, "Use no máximo 120 caracteres."),
  body: z
    .string()
    .trim()
    .min(10, "Texto muito curto.")
    .max(2000, "Use no máximo 2.000 caracteres.")
    .refine((v) => v.includes("{campanha}"), "Inclua o marcador {campanha}."),
  signerName: z.string().trim().max(120, "Use no máximo 120 caracteres.").default(""),
  signerRole: z.string().trim().max(120, "Use no máximo 120 caracteres.").default(""),
  showPartner: z.boolean(),
  partnerLine: z.string().trim().min(3, "Texto muito curto.").max(200, "Use no máximo 200 caracteres."),
  isDefault: z.boolean(),
});
export type TemplateInput = z.input<typeof templateSchema>;

export async function saveTemplate(db: Db, actor: Actor, id: string | null, input: TemplateInput) {
  authorize(actor, "planetary.manage");
  const d = parseInput(templateSchema, input);
  if (id !== null && !uuid.safeParse(id).success) throw new DomainError("not_found", "Modelo não encontrado.");
  return db.transaction(async (tx) => {
    if (d.isDefault)
      await tx
        .update(asteroidCertificateTemplates)
        .set({ isDefault: false })
        .where(eq(asteroidCertificateTemplates.isDefault, true));
    const [row] = id
      ? await tx
          .update(asteroidCertificateTemplates)
          .set(d)
          .where(eq(asteroidCertificateTemplates.id, id))
          .returning({ id: asteroidCertificateTemplates.id })
      : await tx.insert(asteroidCertificateTemplates).values(d).returning({ id: asteroidCertificateTemplates.id });
    if (!row) throw new DomainError("not_found", "Modelo não encontrado.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: id ? "planetary.certificate_template.update" : "planetary.certificate_template.create",
      targetType: "asteroid_certificate_template",
      targetId: row.id,
    });
    return row.id;
  });
}

/** Troca os marcadores do modelo. */
export function fillTemplate(
  body: string,
  v: { campaign: string; period: string; workloadHours: number | null; team: string | null },
): string {
  return body
    .replaceAll("{campanha}", v.campaign)
    .replaceAll("{periodo}", v.period)
    .replaceAll("{carga_horaria}", v.workloadHours ? `${v.workloadHours} horas` : "")
    .replaceAll("{equipe}", v.team ?? "")
    .replace(/\s+([,.;])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------
// Emissão
// ---------------------------------------------------------------------------

async function uniqueCode(db: Db): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const code = generateValidationCode();
    const [a, b] = await Promise.all([
      db.select({ id: asteroidCertificates.id }).from(asteroidCertificates).where(eq(asteroidCertificates.code, code)),
      db.select({ id: courseCertificates.id }).from(courseCertificates).where(eq(courseCertificates.code, code)),
    ]);
    if (a.length === 0 && b.length === 0) return code;
  }
  throw new Error("Não foi possível gerar um código único.");
}

/**
 * Emite o certificado de um participante com participação ativa validada.
 * Devolve o código, ou null se ele já tinha certificado válido.
 */
async function issueOne(db: Db, actor: Actor, participantId: string): Promise<string | null> {
  const [row] = await db
    .select({ p: asteroidParticipants, c: asteroidCampaigns, teamName: asteroidTeams.name })
    .from(asteroidParticipants)
    .innerJoin(asteroidCampaigns, eq(asteroidCampaigns.id, asteroidParticipants.campaignId))
    .leftJoin(asteroidTeams, eq(asteroidTeams.id, asteroidParticipants.teamId))
    .where(eq(asteroidParticipants.id, participantId));
  if (!row) throw new DomainError("not_found", "Participante não encontrado.");
  if (row.p.status !== "active" || !row.p.validatedAt)
    throw new DomainError("not_validated", "A coordenação precisa validar a participação ativa antes do certificado.");
  const [existing] = await db
    .select({ id: asteroidCertificates.id, revokedAt: asteroidCertificates.revokedAt })
    .from(asteroidCertificates)
    .where(eq(asteroidCertificates.participantId, participantId));
  if (existing && !existing.revokedAt) return null;

  const [template] = row.c.certificateTemplateId
    ? await db
        .select()
        .from(asteroidCertificateTemplates)
        .where(eq(asteroidCertificateTemplates.id, row.c.certificateTemplateId))
    : await db.select().from(asteroidCertificateTemplates).where(eq(asteroidCertificateTemplates.isDefault, true));
  if (!template) throw new DomainError("no_template", "Cadastre um modelo de certificado padrão.");

  const period = formatPeriod(row.c.startsOn, row.c.endsOn);
  const values = {
    holderName: row.p.fullName,
    campaignTitle: row.c.title,
    periodLabel: period,
    body: fillTemplate(template.body, {
      campaign: row.c.title,
      period,
      workloadHours: row.c.workloadHours,
      team: row.teamName,
    }),
    signerName: template.signerName,
    signerRole: template.signerRole,
    partnerLine: template.showPartner ? template.partnerLine : null,
    issuedBy: actor.userId,
    issuedAt: new Date(),
    revokedAt: null,
    revokedReason: null,
  };
  const code = await uniqueCode(db);
  // Revogado antes: reemite na mesma linha com código novo (o antigo deixa de valer).
  if (existing) {
    await db
      .update(asteroidCertificates)
      .set({ ...values, code })
      .where(eq(asteroidCertificates.id, existing.id));
  } else {
    await db.insert(asteroidCertificates).values({ ...values, code, participantId });
  }
  if (row.p.userId)
    await notify(db, [row.p.userId], {
      kind: "planetary.certificate",
      title: "Seu certificado da Defesa Planetária está disponível",
      body: row.c.title,
      link: "/defesa-planetaria/certificados",
    });
  return code;
}

export async function issueCertificate(db: Db, actor: Actor, participantId: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(participantId).success) throw new DomainError("not_found", "Participante não encontrado.");
  return db.transaction(async (tx) => {
    const code = await issueOne(tx, actor, participantId);
    if (!code) throw new DomainError("exists", "Este participante já tem certificado válido.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.certificate.issue",
      targetType: "asteroid_participant",
      targetId: participantId,
      details: { code },
    });
    return code;
  });
}

/** Emissão em lote: todos os participantes validados da campanha ainda sem certificado. */
export async function issueCertificatesForCampaign(db: Db, actor: Actor, campaignId: string) {
  authorize(actor, "planetary.manage");
  if (!uuid.safeParse(campaignId).success) throw new DomainError("not_found", "Campanha não encontrada.");
  return db.transaction(async (tx) => {
    const eligible = await tx
      .select({ id: asteroidParticipants.id })
      .from(asteroidParticipants)
      .leftJoin(asteroidCertificates, eq(asteroidCertificates.participantId, asteroidParticipants.id))
      .where(
        and(
          eq(asteroidParticipants.campaignId, campaignId),
          eq(asteroidParticipants.status, "active"),
          isNotNull(asteroidParticipants.validatedAt),
        ),
      );
    let issued = 0;
    for (const p of eligible) if (await issueOne(tx, actor, p.id)) issued++;
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.certificate.issue_batch",
      targetType: "asteroid_campaign",
      targetId: campaignId,
      details: { issued },
    });
    return issued;
  });
}

export async function revokeCertificate(db: Db, actor: Actor, input: { certificateId: string; reason: string }) {
  authorize(actor, "planetary.manage");
  const d = parseInput(
    z.object({
      certificateId: uuid,
      reason: z.string().trim().min(3, "Informe o motivo.").max(500, "Use no máximo 500 caracteres."),
    }),
    input,
  );
  await db.transaction(async (tx) => {
    const done = await tx
      .update(asteroidCertificates)
      .set({ revokedAt: new Date(), revokedReason: d.reason })
      .where(and(eq(asteroidCertificates.id, d.certificateId), isNull(asteroidCertificates.revokedAt)))
      .returning({ id: asteroidCertificates.id });
    if (done.length === 0) throw new DomainError("not_found", "Certificado não encontrado ou já revogado.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "planetary.certificate.revoke",
      targetType: "asteroid_certificate",
      targetId: d.certificateId,
      details: { reason: d.reason },
    });
  });
}

/** Histórico de emissão (painel). */
export async function certificateHistory(db: Db, actor: Actor, limit = 200) {
  authorize(actor, "planetary.manage");
  return db
    .select({
      id: asteroidCertificates.id,
      code: asteroidCertificates.code,
      holderName: asteroidCertificates.holderName,
      campaignTitle: asteroidCertificates.campaignTitle,
      issuedAt: asteroidCertificates.issuedAt,
      revokedAt: asteroidCertificates.revokedAt,
      revokedReason: asteroidCertificates.revokedReason,
    })
    .from(asteroidCertificates)
    .orderBy(desc(asteroidCertificates.issuedAt))
    .limit(limit);
}

export async function myCertificates(db: Db, userId: string) {
  return db
    .select({
      code: asteroidCertificates.code,
      campaignTitle: asteroidCertificates.campaignTitle,
      periodLabel: asteroidCertificates.periodLabel,
      issuedAt: asteroidCertificates.issuedAt,
    })
    .from(asteroidCertificates)
    .innerJoin(asteroidParticipants, eq(asteroidParticipants.id, asteroidCertificates.participantId))
    .where(and(eq(asteroidParticipants.userId, userId), isNull(asteroidCertificates.revokedAt)))
    .orderBy(desc(asteroidCertificates.issuedAt));
}

/** Validação pública: só o que está impresso no certificado. */
export async function verifyCampaignCertificate(db: Db, rawCode: string) {
  const code = normalizeCode(rawCode);
  if (!code) return null;
  const [c] = await db
    .select({
      code: asteroidCertificates.code,
      holderName: asteroidCertificates.holderName,
      campaignTitle: asteroidCertificates.campaignTitle,
      periodLabel: asteroidCertificates.periodLabel,
      partnerLine: asteroidCertificates.partnerLine,
      issuedAt: asteroidCertificates.issuedAt,
      revokedAt: asteroidCertificates.revokedAt,
    })
    .from(asteroidCertificates)
    .where(eq(asteroidCertificates.code, code));
  return c ?? null;
}

/** PDF: só o titular (conta ligada à participação) ou a coordenação. */
export async function getCampaignCertificateForDownload(db: Db, actor: Actor, rawCode: string) {
  const code = normalizeCode(rawCode);
  if (!code || !actor.userId) throw new DomainError("not_found", "Certificado não encontrado.");
  const [row] = await db
    .select({ cert: asteroidCertificates, userId: asteroidParticipants.userId })
    .from(asteroidCertificates)
    .innerJoin(asteroidParticipants, eq(asteroidParticipants.id, asteroidCertificates.participantId))
    .where(eq(asteroidCertificates.code, code));
  if (!row || row.cert.revokedAt) throw new DomainError("not_found", "Certificado não encontrado.");
  if (row.userId !== actor.userId && !can(actor, "planetary.manage"))
    throw new DomainError("not_found", "Certificado não encontrado.");
  return row.cert;
}
