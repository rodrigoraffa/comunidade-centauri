import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { wizardSessions } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recommendMaterials } from "@/modules/library";
import { authorize, type Actor } from "@/modules/permissions";
import { answersSchema, buildReport, RULES_VERSION, type Answers, type AnswersInput, type Report } from "./engine";

export * from "./engine";

const LIMIT_PER_DAY = 30;
const DAY = 86_400_000;

/** Responde o questionário e guarda as respostas; o relatório é gerado a partir delas. */
export async function createWizardSession(db: Db, actor: Actor, input: AnswersInput) {
  authorize(actor, "wizard.use");
  const answers = parseInput(answersSchema, input);
  const recent = await db
    .select({ createdAt: wizardSessions.createdAt })
    .from(wizardSessions)
    .where(eq(wizardSessions.userId, actor.userId!))
    .orderBy(desc(wizardSessions.createdAt))
    .limit(LIMIT_PER_DAY);
  if (recent.length >= LIMIT_PER_DAY && recent.at(-1)!.createdAt.getTime() > Date.now() - DAY)
    throw new DomainError("rate_limited", "Você gerou muitos relatórios hoje. Tente de novo amanhã.");
  const [row] = await db
    .insert(wizardSessions)
    .values({ userId: actor.userId!, title: answers.title, rulesVersion: RULES_VERSION, answers })
    .returning({ id: wizardSessions.id });
  return row!;
}

/** Relatórios da própria pessoa. Ninguém mais vê as respostas. */
export async function listMyWizardSessions(db: Db, actor: Actor) {
  if (!actor.userId) return [];
  return db
    .select({ id: wizardSessions.id, title: wizardSessions.title, createdAt: wizardSessions.createdAt })
    .from(wizardSessions)
    .where(eq(wizardSessions.userId, actor.userId))
    .orderBy(desc(wizardSessions.createdAt))
    .limit(50);
}

async function loadOwn(db: Db, actor: Actor, id: string) {
  authorize(actor, "wizard.use");
  if (!z.uuid().safeParse(id).success) throw new DomainError("not_found", "Relatório não encontrado.");
  const [row] = await db
    .select()
    .from(wizardSessions)
    .where(and(eq(wizardSessions.id, id), eq(wizardSessions.userId, actor.userId!)))
    .limit(1);
  if (!row) throw new DomainError("not_found", "Relatório não encontrado.");
  return row;
}

export interface WizardResult {
  id: string;
  title: string;
  createdAt: Date;
  answers: Answers;
  report: Report;
  materials: Awaited<ReturnType<typeof recommendMaterials>>;
}

/** Relatório completo, com materiais publicados na Biblioteca no momento da consulta. */
export async function getWizardResult(db: Db, actor: Actor, id: string): Promise<WizardResult> {
  const row = await loadOwn(db, actor, id);
  // Respostas guardadas por uma versão anterior continuam válidas: o esquema só cresce.
  const answers = parseInput(answersSchema, row.answers);
  const report = buildReport(answers);
  const materials = await recommendMaterials(db, { ...report.materialQuery, limit: 8 });
  return { id: row.id, title: row.title, createdAt: row.createdAt, answers, report, materials };
}

export async function deleteWizardSession(db: Db, actor: Actor, id: string) {
  const row = await loadOwn(db, actor, id);
  await db.delete(wizardSessions).where(eq(wizardSessions.id, row.id));
}
