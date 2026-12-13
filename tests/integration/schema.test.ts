/**
 * Garante que o esquema Drizzle (src/lib/db/schema.ts) acompanha as migrações SQL.
 */
import { getTableColumns, getTableName, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { afterAll, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { createTestDb } from "../helpers/db";

const { db, close } = createTestDb();
afterAll(close);

const tables = [
  schema.profiles,
  schema.consents,
  schema.platformRoles,
  schema.organizations,
  schema.memberships,
  schema.invitations,
  schema.auditLog,
  schema.forumCategories,
  schema.forums,
  schema.forumAccessList,
  schema.topics,
  schema.posts,
  schema.reports,
  schema.moderationActions,
  schema.notifications,
  schema.materialCategories,
  schema.materials,
  schema.materialFiles,
  schema.contentItems,
  schema.resourceCategories,
  schema.digitalResources,
  schema.contentImportRuns,
  schema.calendarEvents,
  schema.plans,
  schema.affiliations,
  schema.affiliationHistory,
  schema.instagramLinkRequests,
  schema.payments,
  schema.paymentEvents,
  schema.tickets,
  schema.ticketMessages,
  schema.ticketAttachments,
  schema.wizardSessions,
  schema.offerings,
  schema.offeringSessions,
  schema.registrations,
  schema.attendance,
  schema.certificates,
  schema.sealCriteriaVersions,
  schema.sealCriteria,
  schema.sealEvaluators,
  schema.sealApplications,
  schema.sealEvidence,
  schema.sealAttachments,
  schema.sealReviews,
  schema.sealAwards,
  schema.sealHistory,
  schema.organizationScores,
  schema.organizationScoreHistory,
  schema.signInFailures,
  schema.siteSettings,
  schema.siteFaqs,
  schema.organizationRequests,
  schema.organizationRequestFiles,
  schema.organizationRequestHistory,
  schema.platformFlags,
  schema.minorAccounts,
  schema.asteroidSettings,
  schema.asteroidCampaigns,
  schema.asteroidCampaignMilestones,
  schema.asteroidTeams,
  schema.asteroidParticipants,
  schema.asteroidDetections,
  schema.asteroidDetectionCredits,
  schema.asteroidTrainingVideos,
  schema.asteroidVideoProgress,
  schema.asteroidPlatforms,
  schema.asteroidResourceCategories,
  schema.asteroidResources,
  schema.asteroidResourceProgress,
  schema.asteroidXpRules,
  schema.asteroidActivities,
  schema.asteroidXpTransactions,
  schema.asteroidAchievements,
  schema.asteroidUserAchievements,
  schema.asteroidMemberPrefs,
  schema.asteroidCertificateTemplates,
  schema.asteroidCertificates,
] as PgTable[];

describe("esquema Drizzle x banco", () => {
  for (const table of tables) {
    const name = getTableName(table);
    it(`${name}: mesmas colunas`, async () => {
      const rows = await db.execute<{ column_name: string }>(sql`
        select column_name from information_schema.columns
        where table_schema = 'public' and table_name = ${name}
      `);
      const dbCols = rows.map((r) => r.column_name).sort();
      const drizzleCols = Object.values(getTableColumns(table))
        .map((c) => c.name)
        .sort();
      expect(drizzleCols).toEqual(dbCols);
    });
  }
});
