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
  integer,
  boolean,
  char,
  customType,
  date,
  jsonb,
  pgEnum,
  pgSchema,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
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
export const organizationStatusEnum = pgEnum("organization_status", ["pending", "active", "rejected"]);
export const forumAccessEnum = pgEnum("forum_access", ["organization", "selected"]);
export const reportTargetEnum = pgEnum("report_target", ["post", "topic", "organization"]);
export const REPORT_REASONS = [
  "minor_risk",
  "threat",
  "personal_data",
  "harassment",
  "inappropriate",
  "misinformation",
  "copyright",
  "spam",
  "other",
] as const;
export const reportReasonEnum = pgEnum("report_reason", REPORT_REASONS);
export const reportStatusEnum = pgEnum("report_status", ["open", "resolved", "dismissed"]);
export const reportPriorityEnum = pgEnum("report_priority", ["urgent", "high", "normal"]);
export const moderationKindEnum = pgEnum("moderation_kind", [
  "hide",
  "unhide",
  "auto_hide",
  "warning",
  "suspension",
  "block_proposal",
  "block",
  "unblock",
  "remove_member",
]);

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
  postingSuspendedUntil: timestamp("posting_suspended_until", { withTimezone: true }),
  profilePublic: boolean("profile_public").notNull().default(false),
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
  status: organizationStatusEnum("status").notNull().default("active"),
  inepCode: char("inep_code", { length: 8 }),
  area: text("area"),
  reviewNote: text("review_note"),
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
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

export const forumCategories = pgTable("forum_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: citext("slug").notNull(),
  name: text("name").notNull(),
  position: integer("position").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const forums = pgTable("forums", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id"),
  categoryId: uuid("category_id"),
  name: text("name").notNull(),
  description: text("description"),
  access: forumAccessEnum("access").notNull().default("organization"),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
});

export const forumAccessList = pgTable(
  "forum_access_list",
  {
    forumId: uuid("forum_id").notNull(),
    userId: uuid("user_id").notNull(),
    addedBy: uuid("added_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.forumId, t.userId] })],
);

export const topics = pgTable("topics", {
  id: uuid("id").primaryKey().defaultRandom(),
  forumId: uuid("forum_id").notNull(),
  authorId: uuid("author_id"),
  title: text("title").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastPostAt: timestamp("last_post_at", { withTimezone: true }).notNull().defaultNow(),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  hiddenReason: text("hidden_reason"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const posts = pgTable("posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  topicId: uuid("topic_id").notNull(),
  authorId: uuid("author_id"),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  editedAt: timestamp("edited_at", { withTimezone: true }),
  hiddenAt: timestamp("hidden_at", { withTimezone: true }),
  hiddenReason: text("hidden_reason"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  targetType: reportTargetEnum("target_type").notNull(),
  targetId: uuid("target_id").notNull(),
  organizationId: uuid("organization_id"),
  reporterId: uuid("reporter_id"),
  reason: reportReasonEnum("reason").notNull(),
  details: text("details"),
  priority: reportPriorityEnum("priority").notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  status: reportStatusEnum("status").notNull().default("open"),
  resolvedBy: uuid("resolved_by"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolution: text("resolution"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const moderationActions = pgTable("moderation_actions", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  kind: moderationKindEnum("kind").notNull(),
  actorId: uuid("actor_id"),
  targetUserId: uuid("target_user_id"),
  targetType: reportTargetEnum("target_type"),
  targetId: uuid("target_id"),
  reportId: uuid("report_id"),
  reason: text("reason").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  body: text("body"),
  link: text("link"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Fase 4 — conteúdo
// ---------------------------------------------------------------------------

export const materialKindEnum = pgEnum("material_kind", ["library", "maker"]);
export const materialAccessEnum = pgEnum("material_access", ["public", "registered", "affiliates"]);
export const materialStatusEnum = pgEnum("material_status", [
  "draft",
  "submitted",
  "published",
  "rejected",
  "archived",
]);
export const contentSourceEnum = pgEnum("content_source", ["blog", "podcast"]);
export const calendarEventKindEnum = pgEnum("calendar_event_kind", [
  "meteor_shower",
  "observation",
  "community",
  "other",
]);

export const FILE_TYPES = ["pdf", "docx", "pptx", "xlsx", "stl", "png", "jpeg", "webp", "gif", "zip"] as const;
export type FileType = (typeof FILE_TYPES)[number];

export const materialCategories = pgTable("material_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: citext("slug").notNull(),
  name: text("name").notNull(),
  position: integer("position").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const materials = pgTable("materials", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: materialKindEnum("kind").notNull().default("library"),
  slug: citext("slug").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  body: text("body"),
  billOfMaterials: text("bill_of_materials"),
  categoryId: uuid("category_id"),
  educationLevel: text("education_level"),
  olympiad: text("olympiad"),
  tags: text("tags").array().notNull().default([]),
  access: materialAccessEnum("access").notNull().default("public"),
  authorCredit: text("author_credit").notNull(),
  license: text("license").notNull(),
  videoUrl: text("video_url"),
  status: materialStatusEnum("status").notNull().default("draft"),
  featured: boolean("featured").notNull().default(false),
  submittedBy: uuid("submitted_by"),
  organizationId: uuid("organization_id"),
  reviewNote: text("review_note"),
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const materialFiles = pgTable("material_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  materialId: uuid("material_id").notNull(),
  storagePath: text("storage_path").notNull(),
  originalName: text("original_name").notNull(),
  fileType: text("file_type").$type<FileType>().notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  sha256: char("sha256", { length: 64 }).notNull(),
  uploadedBy: uuid("uploaded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const contentItems = pgTable("content_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  source: contentSourceEnum("source").notNull(),
  guid: text("guid").notNull(),
  title: text("title").notNull(),
  link: text("link").notNull(),
  summary: text("summary"),
  imageUrl: text("image_url"),
  audioUrl: text("audio_url"),
  durationSeconds: integer("duration_seconds"),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  hidden: boolean("hidden").notNull().default(false),
  featured: boolean("featured").notNull().default(false),
  editedByAdmin: boolean("edited_by_admin").notNull().default(false),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const contentImportRuns = pgTable("content_import_runs", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  source: contentSourceEnum("source").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  ok: boolean("ok"),
  itemsNew: integer("items_new").notNull().default(0),
  itemsUpdated: integer("items_updated").notNull().default(0),
  error: text("error"),
});

export const calendarEvents = pgTable("calendar_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: calendarEventKindEnum("kind").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  locationNote: text("location_note"),
  organizationId: uuid("organization_id"),
  createdBy: uuid("created_by"),
  hidden: boolean("hidden").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Fase 5 — filiações, pagamentos e suporte (migração 20261208000100_filiacoes.sql)
// ---------------------------------------------------------------------------

export const AFFILIATION_MODALITIES = ["individual", "institutional", "group"] as const;
export const affiliationModalityEnum = pgEnum("affiliation_modality", AFFILIATION_MODALITIES);
export const planStatusEnum = pgEnum("plan_status", ["draft", "pending_approval", "active", "retired"]);
export const affiliationStatusEnum = pgEnum("affiliation_status", [
  "pending_payment",
  "active",
  "expired",
  "cancelled",
]);
export const PAYMENT_METHODS = ["pix", "card", "boleto"] as const;
export const paymentMethodEnum = pgEnum("payment_method", PAYMENT_METHODS);
export const PAYMENT_STATUSES = ["pending", "paid", "overdue", "failed", "cancelled", "refunded"] as const;
export const paymentStatusEnum = pgEnum("payment_status", PAYMENT_STATUSES);
export const TICKET_CATEGORIES = [
  "platform",
  "technical",
  "affiliation",
  "library",
  "clubs",
  "seal",
  "courses",
  "partnership",
  "other",
] as const;
export const ticketCategoryEnum = pgEnum("ticket_category", TICKET_CATEGORIES);
export const TICKET_STATUSES = ["open", "in_progress", "waiting_user", "resolved", "closed"] as const;
export const ticketStatusEnum = pgEnum("ticket_status", TICKET_STATUSES);

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  modality: affiliationModalityEnum("modality").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  benefits: text("benefits").array().notNull().default([]),
  priceCents: integer("price_cents").notNull(),
  durationMonths: integer("duration_months").notNull(),
  grantsExclusiveMaterials: boolean("grants_exclusive_materials").notNull().default(false),
  grantsPrivateForums: boolean("grants_private_forums").notNull().default(false),
  status: planStatusEnum("status").notNull().default("draft"),
  createdBy: uuid("created_by"),
  submittedBy: uuid("submitted_by"),
  approvedBy: uuid("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const affiliations = pgTable("affiliations", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id").notNull(),
  modality: affiliationModalityEnum("modality").notNull(),
  holderUserId: uuid("holder_user_id"),
  holderOrganizationId: uuid("holder_organization_id"),
  status: affiliationStatusEnum("status").notNull().default("pending_payment"),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  autoRenew: boolean("auto_renew").notNull().default(false),
  renewalOf: uuid("renewal_of"),
  createdBy: uuid("created_by"),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancelReason: text("cancel_reason"),
  expiryNotices: integer("expiry_notices").array().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  affiliationId: uuid("affiliation_id").notNull(),
  amountCents: integer("amount_cents").notNull(),
  method: paymentMethodEnum("method").notNull(),
  status: paymentStatusEnum("status").notNull().default("pending"),
  provider: text("provider").notNull(),
  providerRef: text("provider_ref"),
  pixCode: text("pix_code"),
  checkoutUrl: text("checkout_url"),
  dueDate: date("due_date", { mode: "string" }).notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  refundedAt: timestamp("refunded_at", { withTimezone: true }),
  receiptNumber: text("receipt_number"),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const paymentEvents = pgTable("payment_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  provider: text("provider").notNull(),
  eventId: text("event_id").notNull(),
  paymentId: uuid("payment_id"),
  status: paymentStatusEnum("status"),
  payload: jsonb("payload").notNull().default({}),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tickets = pgTable("tickets", {
  id: uuid("id").primaryKey().defaultRandom(),
  number: integer("number")
    .notNull()
    .default(sql`nextval('public.ticket_number_seq')`),
  ownerId: uuid("owner_id").notNull(),
  category: ticketCategoryEnum("category").notNull(),
  subject: text("subject").notNull(),
  status: ticketStatusEnum("status").notNull().default("open"),
  assignedTo: uuid("assigned_to"),
  resolution: text("resolution"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketMessages = pgTable("ticket_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  ticketId: uuid("ticket_id").notNull(),
  authorId: uuid("author_id"),
  body: text("body").notNull(),
  internal: boolean("internal").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const TICKET_FILE_TYPES = ["pdf", "png", "jpg", "webp"] as const;
export const ticketAttachments = pgTable("ticket_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  ticketId: uuid("ticket_id").notNull(),
  storagePath: text("storage_path").notNull(),
  originalName: text("original_name").notNull(),
  fileType: text("file_type").$type<(typeof TICKET_FILE_TYPES)[number]>().notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  uploadedBy: uuid("uploaded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
