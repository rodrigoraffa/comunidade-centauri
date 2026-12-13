import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { FAQ_PAGES, siteFaqs, siteSettings, type SITE_SETTING_KEYS } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { authorize, type Actor } from "@/modules/permissions";

/**
 * Configurações e perguntas frequentes das páginas públicas (D-042).
 * Leitura aberta (as páginas são públicas); edição só da administração Centauri
 * (`site.manage`), com registro em audit_log.
 */

export type SiteSettingKey = (typeof SITE_SETTING_KEYS)[number];
export type FaqPage = (typeof FAQ_PAGES)[number];

export const FAQ_PAGE_LABELS: Record<FaqPage, string> = {
  apoiador: "Membro Apoiador (/apoiador)",
  planos: "Planos (/planos)",
  organizacoes: "Cadastro de organizações (/cadastrar-organizacao)",
};

// ---------------------------------------------------------------------------
// Configurações
// ---------------------------------------------------------------------------

async function readSetting(db: Db, key: SiteSettingKey): Promise<string | null> {
  const [row] = await db.select({ value: siteSettings.value }).from(siteSettings).where(eq(siteSettings.key, key));
  return row?.value ?? null;
}

/**
 * Link oficial de assinatura no Instagram. O valor do painel vence; sem ele, vale a
 * variável INSTAGRAM_PROFILE_URL (configuração antiga, mantida como valor inicial).
 */
export async function instagramSubscribeUrl(db: Db): Promise<string | null> {
  const saved = await readSetting(db, "instagram_subscribe_url");
  if (saved) return saved;
  // Lida direto (e conferida) para não exigir as demais variáveis do servidor.
  const fromEnv = process.env.INSTAGRAM_PROFILE_URL?.trim();
  return fromEnv && /^https:\/\/[^\s]+$/.test(fromEnv) ? fromEnv : null;
}

/** Texto livre sobre o valor da assinatura (ex.: "R$ 7,99 por mês, cobrado pelo Instagram"). */
export async function supporterPriceNote(db: Db): Promise<string | null> {
  return readSetting(db, "supporter_price_note");
}

const httpsUrl = z
  .string()
  .trim()
  .max(500, "Use no máximo 500 caracteres.")
  .refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), "Informe um endereço que comece com https://.");

const settingsSchema = z.object({
  instagramSubscribeUrl: httpsUrl,
  supporterPriceNote: z.string().trim().max(200, "Use no máximo 200 caracteres.").default(""),
});
export type SettingsInput = z.input<typeof settingsSchema>;

/** Grava as configurações; campo vazio apaga (volta ao valor inicial). */
export async function saveSupporterSettings(db: Db, actor: Actor, input: SettingsInput) {
  authorize(actor, "site.manage");
  const data = parseInput(settingsSchema, input);
  const entries: [SiteSettingKey, string][] = [
    ["instagram_subscribe_url", data.instagramSubscribeUrl],
    ["supporter_price_note", data.supporterPriceNote],
  ];
  await db.transaction(async (tx) => {
    for (const [key, value] of entries) {
      if (value === "") {
        await tx.delete(siteSettings).where(eq(siteSettings.key, key));
      } else {
        await tx
          .insert(siteSettings)
          .values({ key, value, updatedBy: actor.userId })
          .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedBy: actor.userId } });
      }
    }
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "site.settings.update",
      targetType: "site_settings",
      details: { instagramSubscribeUrl: data.instagramSubscribeUrl, supporterPriceNote: data.supporterPriceNote },
    });
  });
}

// ---------------------------------------------------------------------------
// Perguntas frequentes
// ---------------------------------------------------------------------------

export async function publishedFaqs(db: Db, page: FaqPage) {
  return db
    .select({ id: siteFaqs.id, question: siteFaqs.question, answer: siteFaqs.answer })
    .from(siteFaqs)
    .where(and(eq(siteFaqs.page, page), eq(siteFaqs.published, true)))
    .orderBy(asc(siteFaqs.position), asc(siteFaqs.createdAt));
}

export async function listFaqsForAdmin(db: Db, actor: Actor) {
  authorize(actor, "site.manage");
  return db.select().from(siteFaqs).orderBy(asc(siteFaqs.page), asc(siteFaqs.position), asc(siteFaqs.createdAt));
}

const faqSchema = z.object({
  page: z.enum(FAQ_PAGES, { error: "Escolha a página." }),
  question: z.string().trim().min(5, "Pergunta muito curta.").max(200, "Use no máximo 200 caracteres."),
  answer: z.string().trim().min(5, "Resposta muito curta.").max(2000, "Use no máximo 2.000 caracteres."),
  position: z.coerce.number().int().min(0, "Mínimo 0.").max(999, "Máximo 999.").default(0),
  published: z.boolean().default(false),
});
export type FaqInput = z.input<typeof faqSchema>;

const idSchema = z.uuid("Pergunta não encontrada.");

/** Cria (id null) ou altera uma pergunta. */
export async function saveFaq(db: Db, actor: Actor, id: string | null, input: FaqInput) {
  authorize(actor, "site.manage");
  const data = parseInput(faqSchema, input);
  if (id !== null && !idSchema.safeParse(id).success) throw new DomainError("not_found", "Pergunta não encontrada.");
  return db.transaction(async (tx) => {
    const [row] = id
      ? await tx.update(siteFaqs).set(data).where(eq(siteFaqs.id, id)).returning({ id: siteFaqs.id })
      : await tx
          .insert(siteFaqs)
          .values({ ...data, createdBy: actor.userId })
          .returning({ id: siteFaqs.id });
    if (!row) throw new DomainError("not_found", "Pergunta não encontrada.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: id ? "site.faq.update" : "site.faq.create",
      targetType: "site_faq",
      targetId: row.id,
      details: { page: data.page, published: data.published },
    });
    return row.id;
  });
}

export async function deleteFaq(db: Db, actor: Actor, id: string) {
  authorize(actor, "site.manage");
  if (!idSchema.safeParse(id).success) throw new DomainError("not_found", "Pergunta não encontrada.");
  await db.transaction(async (tx) => {
    const gone = await tx.delete(siteFaqs).where(eq(siteFaqs.id, id)).returning({ id: siteFaqs.id });
    if (gone.length === 0) throw new DomainError("not_found", "Pergunta não encontrada.");
    await recordAudit(tx, { actorId: actor.userId, action: "site.faq.delete", targetType: "site_faq", targetId: id });
  });
}
export * from "./links";
