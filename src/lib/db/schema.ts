/**
 * Esquema Drizzle — espelho tipado das migrações em supabase/migrations.
 *
 * A fonte da verdade do banco são as migrações SQL (com RLS, gatilhos e
 * restrições). Este arquivo só descreve as tabelas para consultas tipadas.
 * Ao criar uma migração, atualize este arquivo no mesmo PR; o teste de
 * integração `tests/integration/schema.test.ts` falha se as colunas divergirem.
 */
import {
  bigint,
  boolean,
  char,
  customType,
  jsonb,
  pgEnum,
  pgSchema,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { ORGANIZATION_ROLES, ORGANIZATION_TYPES, PLATFORM_ROLES } from "@/modules/permissions/types";

const citext = customType<{ data: string }>({ dataType: () => "citext" });

// Tabela do Supabase Auth (somente leitura pela aplicação).
const auth = pgSchema("auth");
export const authUsers = auth.table("users", {
  id: uuid("id").primaryKey(),
  email: text("email"),
  emailConfirmedAt: timestamp("email_confirmed_at", { withTimezone: true }),
  lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }),
});

export const platformRoleEnum = pgEnum("platform_role", PLATFORM_ROLES);
export const organizationTypeEnum = pgEnum("organization_type", ORGANIZATION_TYPES);
export const organizationRoleEnum = pgEnum("organization_role", ORGANIZATION_ROLES);
export const membershipStatusEnum = pgEnum("membership_status", ["invited", "pending", "active", "removed"]);
export const accountStatusEnum = pgEnum("account_status", ["active", "blocked"]);
export const visibilityEnum = pgEnum("visibility", ["public", "members", "private"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey(),
  displayName: text("display_name").notNull(),
  municipalityIbge: char("municipality_ibge", { length: 7 }),
  bio: text("bio"),
  status: accountStatusEnum("status").notNull().default("active"),
  blockedReason: text("blocked_reason"),
  blockedAt: timestamp("blocked_at", { withTimezone: true }),
  ...timestamps,
});

export const consents = pgTable("consents", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  userId: uuid("user_id").notNull(),
  kind: text("kind").notNull(),
  documentVersion: text("document_version").notNull(),
  granted: boolean("granted").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const platformRoles = pgTable(
  "platform_roles",
  {
    userId: uuid("user_id").notNull(),
    role: platformRoleEnum("role").notNull(),
    grantedBy: uuid("granted_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.role] })],
);

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  type: organizationTypeEnum("type").notNull(),
  parentId: uuid("parent_id"),
  slug: citext("slug").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  municipalityIbge: char("municipality_ibge", { length: 7 }),
  visibility: visibilityEnum("visibility").notNull().default("public"),
  createdBy: uuid("created_by"),
  ...timestamps,
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const memberships = pgTable("memberships", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull(),
  userId: uuid("user_id").notNull(),
  role: organizationRoleEnum("role").notNull().default("member"),
  status: membershipStatusEnum("status").notNull().default("pending"),
  invitedBy: uuid("invited_by"),
  ...timestamps,
});

export const invitations = pgTable("invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull(),
  email: citext("email").notNull(),
  role: organizationRoleEnum("role").notNull().default("member"),
  tokenHash: text("token_hash").notNull(),
  invitedBy: uuid("invited_by"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = pgTable("audit_log", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  actorId: uuid("actor_id"),
  action: text("action").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  organizationId: uuid("organization_id"),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  sensitivity: text("sensitivity").$type<"partial" | "restricted">().notNull().default("partial"),
});
