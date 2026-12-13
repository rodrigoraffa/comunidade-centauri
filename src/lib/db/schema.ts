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
  numeric,
  pgEnum,
  pgSchema,
  pgTable,
  primaryKey,
  smallint,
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
  /** Dados do cadastro (lidos só pelo servidor; ex.: @ do Instagram informado na entrada do apoiador). */
  rawUserMetaData: jsonb("raw_user_meta_data"),
});

export const platformRoleEnum = pgEnum("platform_role", PLATFORM_ROLES);
export const organizationTypeEnum = pgEnum("organization_type", ORGANIZATION_TYPES);
export const organizationRoleEnum = pgEnum("organization_role", ORGANIZATION_ROLES);
export const membershipStatusEnum = pgEnum("membership_status", ["invited", "pending", "active", "removed"]);
export const accountStatusEnum = pgEnum("account_status", ["active", "blocked", "pending_guardian"]);
export const visibilityEnum = pgEnum("visibility", ["public", "members", "private"]);
/** Nível de acesso (Membro Apoiador, migração 20261211000100_apoiador_tipos.sql). */
export const AUDIENCE_LEVELS = ["public", "registered", "supporters"] as const;
export const audienceLevelEnum = pgEnum("audience_level", AUDIENCE_LEVELS);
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
  fullName: text("full_name"),
  cardOrganizationId: uuid("card_organization_id"),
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
  logoPath: text("logo_path"),
  website: text("website"),
  socialLinks: text("social_links"),
  foundedOn: date("founded_on", { mode: "string" }),
  city: text("city"),
  state: char("state", { length: 2 }),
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
  audience: audienceLevelEnum("audience").notNull().default("registered"),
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
  contentItemId: uuid("content_item_id"),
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

// Recursos digitais da Biblioteca (links externos curados; D-031)
export const resourceSectionEnum = pgEnum("resource_section", ["digital", "club"]);
export const resourceLevelEnum = pgEnum("resource_level", ["basic", "intermediate", "advanced"]);
export const resourceFormatEnum = pgEnum("resource_format", ["article", "podcast", "course"]);

export const resourceCategories = pgTable("resource_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  section: resourceSectionEnum("section").notNull(),
  slug: citext("slug").notNull(),
  name: text("name").notNull(),
  position: integer("position").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const digitalResources = pgTable("digital_resources", {
  id: uuid("id").primaryKey().defaultRandom(),
  section: resourceSectionEnum("section").notNull(),
  categoryId: uuid("category_id").notNull(),
  title: text("title").notNull(),
  institution: text("institution"),
  summary: text("summary").notNull(),
  url: text("url").notNull(),
  level: resourceLevelEnum("level"),
  languages: text("languages"),
  format: resourceFormatEnum("format"),
  durationLabel: text("duration_label"),
  position: integer("position").notNull().default(0),
  hidden: boolean("hidden").notNull().default(false),
  featured: boolean("featured").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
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
  audience: audienceLevelEnum("audience").notNull().default("registered"),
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
  "suspended",
]);
// Membro Apoiador (migração 20261211000100_apoiador_tipos.sql)
export const PLAN_CHANNELS = ["internal", "instagram"] as const;
export const planChannelEnum = pgEnum("plan_channel", PLAN_CHANNELS);
export const AFFILIATION_SOURCES = ["payment", "instagram", "manual"] as const;
export const affiliationSourceEnum = pgEnum("affiliation_source", AFFILIATION_SOURCES);
export const LINK_REQUEST_STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;
export const linkRequestStatusEnum = pgEnum("link_request_status", LINK_REQUEST_STATUSES);
export const AFFILIATION_EVENTS = [
  "created",
  "approved",
  "renewed",
  "suspended",
  "reactivated",
  "expired",
  "cancelled",
] as const;
export const affiliationEventEnum = pgEnum("affiliation_event", AFFILIATION_EVENTS);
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
  channel: planChannelEnum("channel").notNull().default("internal"),
  grantsSupporterArea: boolean("grants_supporter_area").notNull().default(false),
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
  source: affiliationSourceEnum("source").notNull().default("payment"),
  approvedBy: uuid("approved_by"),
  validatedAt: timestamp("validated_at", { withTimezone: true }),
  reviewDueAt: timestamp("review_due_at", { withTimezone: true }),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  suspendedBy: uuid("suspended_by"),
  suspensionReason: text("suspension_reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const affiliationHistory = pgTable("affiliation_history", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  affiliationId: uuid("affiliation_id").notNull(),
  event: affiliationEventEnum("event").notNull(),
  actorId: uuid("actor_id"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  reason: text("reason"),
  details: jsonb("details").notNull().default({}),
});

export const instagramLinkRequests = pgTable("instagram_link_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  instagramUsername: citext("instagram_username").notNull(),
  verificationCode: text("verification_code").notNull(),
  status: linkRequestStatusEnum("status").notNull().default("pending"),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewNote: text("review_note"),
  affiliationId: uuid("affiliation_id"),
});

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  affiliationId: uuid("affiliation_id"),
  registrationId: uuid("registration_id"),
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

// ---------------------------------------------------------------------------
// Fase 6 — Formação
// ---------------------------------------------------------------------------

export const wizardSessions = pgTable("wizard_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  title: text("title").notNull(),
  rulesVersion: text("rules_version").notNull(),
  answers: jsonb("answers").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const OFFERING_KINDS = ["course", "event"] as const;
export const offeringKindEnum = pgEnum("offering_kind", OFFERING_KINDS);
export const OFFERING_FORMATS = ["online", "in_person", "hybrid"] as const;
export const offeringFormatEnum = pgEnum("offering_format", OFFERING_FORMATS);
export const OFFERING_STATUSES = ["draft", "pending_approval", "published", "cancelled", "finished"] as const;
export const offeringStatusEnum = pgEnum("offering_status", OFFERING_STATUSES);

export const offerings = pgTable("offerings", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: offeringKindEnum("kind").notNull(),
  slug: citext("slug").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  description: text("description").notNull().default(""),
  format: offeringFormatEnum("format").notNull(),
  location: text("location"),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  workloadHours: integer("workload_hours").notNull().default(0),
  seats: integer("seats"),
  registrationClosesAt: timestamp("registration_closes_at", { withTimezone: true }),
  priceCents: integer("price_cents").notNull().default(0),
  affiliatePriceCents: integer("affiliate_price_cents"),
  /** Inscrição fora da plataforma (D-047). */
  externalUrl: text("external_url"),
  /** Capa 16:9 no bucket `logos` (D-048). */
  coverPath: text("cover_path"),
  certificate: boolean("certificate").notNull().default(false),
  minAttendancePct: integer("min_attendance_pct").notNull().default(75),
  status: offeringStatusEnum("status").notNull().default("draft"),
  createdBy: uuid("created_by"),
  submittedBy: uuid("submitted_by"),
  approvedBy: uuid("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  cancelReason: text("cancel_reason"),
  audience: audienceLevelEnum("audience").notNull().default("registered"),
  ...timestamps,
});

export const offeringSessions = pgTable("offering_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  offeringId: uuid("offering_id").notNull(),
  title: text("title").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const registrationStatusEnum = pgEnum("registration_status", ["pending_payment", "confirmed", "cancelled"]);

export const registrations = pgTable("registrations", {
  id: uuid("id").primaryKey().defaultRandom(),
  offeringId: uuid("offering_id").notNull(),
  userId: uuid("user_id").notNull(),
  status: registrationStatusEnum("status").notNull().default("pending_payment"),
  priceCents: integer("price_cents").notNull().default(0),
  affiliatePrice: boolean("affiliate_price").notNull().default(false),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancelReason: text("cancel_reason"),
  ...timestamps,
});

export const attendance = pgTable(
  "attendance",
  {
    registrationId: uuid("registration_id").notNull(),
    sessionId: uuid("session_id").notNull(),
    present: boolean("present").notNull(),
    recordedBy: uuid("recorded_by"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.registrationId, t.sessionId] })],
);

export const certificates = pgTable("certificates", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull(),
  registrationId: uuid("registration_id").notNull(),
  holderName: text("holder_name").notNull(),
  offeringTitle: text("offering_title").notNull(),
  offeringKind: offeringKindEnum("offering_kind").notNull(),
  workloadHours: integer("workload_hours").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  issuedBy: uuid("issued_by"),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedReason: text("revoked_reason"),
});

export const sealVersionStatusEnum = pgEnum("seal_version_status", ["draft", "pending_approval", "active", "retired"]);

export interface SealLevel {
  name: string;
  minScore: number;
}

export const sealCriteriaVersions = pgTable("seal_criteria_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  levels: jsonb("levels").$type<SealLevel[]>().notNull().default([]),
  validityMonths: integer("validity_months").notNull(),
  divergenceThreshold: integer("divergence_threshold").notNull(),
  appealDays: integer("appeal_days").notNull(),
  retryMonths: integer("retry_months").notNull(),
  status: sealVersionStatusEnum("status").notNull().default("draft"),
  createdBy: uuid("created_by"),
  submittedBy: uuid("submitted_by"),
  approvedBy: uuid("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  ...timestamps,
});

export const sealCriteria = pgTable("seal_criteria", {
  id: uuid("id").primaryKey().defaultRandom(),
  versionId: uuid("version_id").notNull(),
  position: integer("position").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  evidenceHint: text("evidence_hint").notNull().default(""),
  points: integer("points").notNull(),
  mandatory: boolean("mandatory").notNull().default(false),
});

export const sealEvaluators = pgTable("seal_evaluators", {
  userId: uuid("user_id").primaryKey(),
  designatedBy: uuid("designated_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const SEAL_APPLICATION_STATUSES = [
  "draft",
  "submitted",
  "returned",
  "in_review",
  "decided",
  "appealed",
  "closed",
  "withdrawn",
] as const;
export const sealApplicationStatusEnum = pgEnum("seal_application_status", SEAL_APPLICATION_STATUSES);

export const sealApplications = pgTable("seal_applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  schoolId: uuid("school_id").notNull(),
  versionId: uuid("version_id").notNull(),
  status: sealApplicationStatusEnum("status").notNull().default("draft"),
  requestedBy: uuid("requested_by"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  returnedNote: text("returned_note"),
  returnedCount: integer("returned_count").notNull().default(0),
  score: numeric("score", { precision: 5, scale: 2, mode: "number" }),
  level: text("level"),
  opinion: text("opinion"),
  decidedBy: uuid("decided_by"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  appealText: text("appeal_text"),
  appealedAt: timestamp("appealed_at", { withTimezone: true }),
  ...timestamps,
});

export const sealEvidence = pgTable(
  "seal_evidence",
  {
    applicationId: uuid("application_id").notNull(),
    criterionId: uuid("criterion_id").notNull(),
    description: text("description").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.applicationId, t.criterionId] })],
);

export const sealAttachments = pgTable("seal_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  applicationId: uuid("application_id").notNull(),
  criterionId: uuid("criterion_id"),
  storagePath: text("storage_path").notNull(),
  originalName: text("original_name").notNull(),
  fileType: text("file_type").$type<(typeof TICKET_FILE_TYPES)[number]>().notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  uploadedBy: uuid("uploaded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sealReviewStageEnum = pgEnum("seal_review_stage", ["initial", "tiebreak", "appeal"]);

export const sealReviews = pgTable("seal_reviews", {
  id: uuid("id").primaryKey().defaultRandom(),
  applicationId: uuid("application_id").notNull(),
  evaluatorId: uuid("evaluator_id").notNull(),
  stage: sealReviewStageEnum("stage").notNull(),
  assignedBy: uuid("assigned_by"),
  assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
  conflictDeclaredAt: timestamp("conflict_declared_at", { withTimezone: true }),
  scores: jsonb("scores").$type<Record<string, 0 | 1 | 2>>().notNull().default({}),
  comments: jsonb("comments").$type<Record<string, string>>().notNull().default({}),
  opinion: text("opinion"),
  total: numeric("total", { precision: 5, scale: 2, mode: "number" }),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
});

export const sealAwardStatusEnum = pgEnum("seal_award_status", ["active", "suspended", "cancelled", "expired"]);

export const sealAwards = pgTable("seal_awards", {
  id: uuid("id").primaryKey().defaultRandom(),
  applicationId: uuid("application_id").notNull(),
  schoolId: uuid("school_id").notNull(),
  level: text("level").notNull(),
  score: numeric("score", { precision: 5, scale: 2, mode: "number" }).notNull(),
  code: text("code").notNull(),
  awardedAt: timestamp("awarded_at", { withTimezone: true }).notNull(),
  validUntil: timestamp("valid_until", { withTimezone: true }).notNull(),
  status: sealAwardStatusEnum("status").notNull().default("active"),
  statusReason: text("status_reason"),
  statusChangedAt: timestamp("status_changed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sealHistory = pgTable("seal_history", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  applicationId: uuid("application_id").notNull(),
  actorId: uuid("actor_id"),
  kind: text("kind").notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Categorias gamificadas dos clubes (D-037)
// ---------------------------------------------------------------------------

export const organizationScores = pgTable("organization_scores", {
  organizationId: uuid("organization_id").primaryKey(),
  points: integer("points").notNull(),
  category: text("category").notNull(),
  breakdown: jsonb("breakdown").notNull(),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const organizationScoreHistory = pgTable("organization_score_history", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  organizationId: uuid("organization_id").notNull(),
  points: integer("points").notNull(),
  category: text("category").notNull(),
  breakdown: jsonb("breakdown").notNull(),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Tentativas de login erradas (D-038). Só o hash do e-mail ou do IP. */
export const signInFailures = pgTable("sign_in_failures", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  kind: text("kind").notNull(),
  keyHash: text("key_hash").notNull(),
  attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Configurações do site e perguntas frequentes (D-042)
// ---------------------------------------------------------------------------

export const SITE_SETTING_KEYS = ["instagram_subscribe_url", "supporter_price_note"] as const;

export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedBy: uuid("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const FAQ_PAGES = ["apoiador", "planos", "organizacoes"] as const;
export const faqPageEnum = pgEnum("faq_page", FAQ_PAGES);

export const siteFaqs = pgTable("site_faqs", {
  id: uuid("id").primaryKey().defaultRandom(),
  page: faqPageEnum("page").notNull(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  position: integer("position").notNull().default(0),
  published: boolean("published").notNull().default(true),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Solicitações de organizações (D-043)
// ---------------------------------------------------------------------------

export const ORGANIZATION_REQUEST_STATUSES = [
  "awaiting_form",
  "received",
  "in_review",
  "changes_requested",
  "approved",
  "rejected",
] as const;
export const organizationRequestStatusEnum = pgEnum("organization_request_status", ORGANIZATION_REQUEST_STATUSES);

export const ORGANIZATION_REQUEST_KINDS = [
  "astronomy_club",
  "science_club",
  "rocket_team",
  "robotics_team",
  "study_group",
  "school",
  "other",
] as const;
export const organizationRequestKindEnum = pgEnum("organization_request_kind", ORGANIZATION_REQUEST_KINDS);

export const ORGANIZATION_REQUEST_EVENTS = [
  "contact",
  "link_created",
  "submitted",
  "in_review",
  "changes_requested",
  "note",
  "approved",
  "rejected",
] as const;
export const organizationRequestEventEnum = pgEnum("organization_request_event", ORGANIZATION_REQUEST_EVENTS);

export const organizationRequests = pgTable("organization_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  status: organizationRequestStatusEnum("status").notNull().default("awaiting_form"),
  formTokenHash: text("form_token_hash"),
  formTokenExpiresAt: timestamp("form_token_expires_at", { withTimezone: true }),
  contactName: text("contact_name"),
  contactEmail: citext("contact_email"),
  contactMessage: text("contact_message"),
  contactIpHash: text("contact_ip_hash"),
  orgName: text("org_name").notNull(),
  kind: organizationRequestKindEnum("kind"),
  linkedInstitution: text("linked_institution"),
  city: text("city"),
  state: char("state", { length: 2 }),
  website: text("website"),
  socialLinks: text("social_links"),
  leaderUserId: uuid("leader_user_id"),
  leaderFullName: text("leader_full_name"),
  leaderEmail: citext("leader_email"),
  leaderPhone: text("leader_phone"),
  leaderRole: text("leader_role"),
  leaderRelationship: text("leader_relationship"),
  scienceAreas: text("science_areas")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  description: text("description"),
  foundedOn: date("founded_on", { mode: "string" }),
  approxMembers: integer("approx_members"),
  projects: text("projects"),
  competitions: text("competitions"),
  logoPath: text("logo_path"),
  changesMessage: text("changes_message"),
  decisionNote: text("decision_note"),
  adminNotes: text("admin_notes"),
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  organizationId: uuid("organization_id"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ORGANIZATION_REQUEST_FILE_TYPES = ["pdf", "png", "jpeg", "webp"] as const;

export const organizationRequestFiles = pgTable("organization_request_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestId: uuid("request_id").notNull(),
  storagePath: text("storage_path").notNull(),
  originalName: text("original_name").notNull(),
  fileType: text("file_type").$type<(typeof ORGANIZATION_REQUEST_FILE_TYPES)[number]>().notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  uploadedBy: uuid("uploaded_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const organizationRequestHistory = pgTable("organization_request_history", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  requestId: uuid("request_id").notNull(),
  event: organizationRequestEventEnum("event").notNull(),
  actorId: uuid("actor_id"),
  note: text("note"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// D-045: cadastro de menores com aprovação do responsável
// ---------------------------------------------------------------------------

export const platformFlags = pgTable("platform_flags", {
  key: text("key").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  minAge: smallint("min_age"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const GUARDIAN_CONSENT_STATUSES = ["pending", "approved", "declined", "revoked"] as const;
export const guardianConsentStatusEnum = pgEnum("guardian_consent_status", GUARDIAN_CONSENT_STATUSES);

export const GUARDIAN_RELATIONSHIPS = ["mother", "father", "tutor", "legal_guardian", "other_legal"] as const;

export const minorAccounts = pgTable("minor_accounts", {
  userId: uuid("user_id").primaryKey(),
  birthDate: date("birth_date", { mode: "string" }).notNull(),
  guardianEmail: citext("guardian_email").notNull(),
  consentStatus: guardianConsentStatusEnum("consent_status").notNull().default("pending"),
  tokenHash: text("token_hash"),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  guardianUserId: uuid("guardian_user_id"),
  guardianName: text("guardian_name"),
  guardianRelationship: text("guardian_relationship").$type<(typeof GUARDIAN_RELATIONSHIPS)[number]>(),
  consentVersion: text("consent_version"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// D-046: Defesa Planetária (campanhas de busca por asteroides)
// ---------------------------------------------------------------------------

export const asteroidSettings = pgTable("asteroid_settings", {
  id: smallint("id").primaryKey().default(1),
  title: text("title").notNull(),
  tagline: text("tagline").notNull(),
  heroSubtitle: text("hero_subtitle").notNull(),
  description: text("description").notNull(),
  highlight: text("highlight").notNull(),
  partnershipTitle: text("partnership_title").notNull(),
  partnershipSubtitle: text("partnership_subtitle").notNull(),
  howToParticipate: text("how_to_participate").notNull().default(""),
  partnerLogoPath: text("partner_logo_path"),
  partnerLogoAlt: text("partner_logo_alt").notNull().default("IASC"),
  rankingEnabled: boolean("ranking_enabled").notNull().default(false),
  updatedBy: uuid("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ASTEROID_CAMPAIGN_STATUSES = [
  "awaiting_registration",
  "registration_open",
  "registration_closed",
  "in_progress",
  "completed",
  "cancelled",
] as const;
export const asteroidCampaignStatusEnum = pgEnum("asteroid_campaign_status", ASTEROID_CAMPAIGN_STATUSES);
export const ASTEROID_REGISTRATION_MODES = ["internal", "external", "none"] as const;
export const asteroidRegistrationModeEnum = pgEnum("asteroid_registration_mode", ASTEROID_REGISTRATION_MODES);

export const asteroidCampaigns = pgTable("asteroid_campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull(),
  number: integer("number"),
  year: integer("year").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  about: text("about").notNull().default(""),
  registrationStartsOn: date("registration_starts_on", { mode: "string" }),
  registrationEndsOn: date("registration_ends_on", { mode: "string" }),
  startsOn: date("starts_on", { mode: "string" }).notNull(),
  endsOn: date("ends_on", { mode: "string" }).notNull(),
  statusOverride: asteroidCampaignStatusEnum("status_override"),
  registrationMode: asteroidRegistrationModeEnum("registration_mode").notNull().default("internal"),
  registrationUrl: text("registration_url"),
  participationInfo: text("participation_info").notNull().default(""),
  publicTeamsCount: integer("public_teams_count"),
  publicParticipantsCount: integer("public_participants_count"),
  preliminaryDetectionsCount: integer("preliminary_detections_count"),
  provisionalDetectionsCount: integer("provisional_detections_count"),
  resultsSummary: text("results_summary").notNull().default(""),
  certificatesInfo: text("certificates_info").notNull().default(""),
  workloadHours: integer("workload_hours"),
  published: boolean("published").notNull().default(false),
  certificateTemplateId: uuid("certificate_template_id"),
  createdBy: uuid("created_by"),
  ...timestamps,
});

export const asteroidCampaignMilestones = pgTable("asteroid_campaign_milestones", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignId: uuid("campaign_id").notNull(),
  startsOn: date("starts_on", { mode: "string" }).notNull(),
  endsOn: date("ends_on", { mode: "string" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const asteroidTeams = pgTable("asteroid_teams", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignId: uuid("campaign_id").notNull(),
  name: text("name").notNull(),
  organizationId: uuid("organization_id"),
  institution: text("institution").notNull().default(""),
  city: text("city").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ASTEROID_PARTICIPANT_STATUSES = ["applied", "active", "withdrawn", "rejected"] as const;
export const asteroidParticipantStatusEnum = pgEnum("asteroid_participant_status", ASTEROID_PARTICIPANT_STATUSES);

export const asteroidParticipants = pgTable("asteroid_participants", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignId: uuid("campaign_id").notNull(),
  userId: uuid("user_id"),
  teamId: uuid("team_id"),
  fullName: text("full_name").notNull(),
  status: asteroidParticipantStatusEnum("status").notNull().default("applied"),
  applicationNote: text("application_note").notNull().default(""),
  validatedAt: timestamp("validated_at", { withTimezone: true }),
  validatedBy: uuid("validated_by"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  coordinationNotes: text("coordination_notes").notNull().default(""),
  createdBy: uuid("created_by"),
  ...timestamps,
});

export const ASTEROID_DETECTION_STATUSES = ["preliminary", "provisional", "not_confirmed"] as const;
export const asteroidDetectionStatusEnum = pgEnum("asteroid_detection_status", ASTEROID_DETECTION_STATUSES);

export const asteroidDetections = pgTable("asteroid_detections", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignId: uuid("campaign_id").notNull(),
  teamId: uuid("team_id"),
  designation: text("designation").notNull(),
  observedOn: date("observed_on", { mode: "string" }),
  status: asteroidDetectionStatusEnum("status").notNull().default("preliminary"),
  notes: text("notes").notNull().default(""),
  validatedAt: timestamp("validated_at", { withTimezone: true }),
  validatedBy: uuid("validated_by"),
  createdBy: uuid("created_by"),
  ...timestamps,
});

export const asteroidDetectionCredits = pgTable(
  "asteroid_detection_credits",
  {
    detectionId: uuid("detection_id").notNull(),
    participantId: uuid("participant_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.detectionId, t.participantId] })],
);

export const asteroidTrainingVideos = pgTable("asteroid_training_videos", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  youtubeId: text("youtube_id"),
  position: integer("position").notNull().default(0),
  published: boolean("published").notNull().default(false),
  xpRuleKey: text("xp_rule_key"),
  ...timestamps,
});

export const asteroidVideoProgress = pgTable(
  "asteroid_video_progress",
  {
    userId: uuid("user_id").notNull(),
    videoId: uuid("video_id").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.videoId] })],
);

export const asteroidPlatforms = pgTable("asteroid_platforms", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  purpose: text("purpose").notNull().default(""),
  instructions: text("instructions").notNull().default(""),
  url: text("url"),
  logoPath: text("logo_path"),
  position: integer("position").notNull().default(0),
  published: boolean("published").notNull().default(true),
  ...timestamps,
});

export const asteroidResourceCategories = pgTable("asteroid_resource_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  position: integer("position").notNull().default(0),
});

export const ASTEROID_RESOURCE_LEVELS = ["basic", "intermediate", "advanced"] as const;
export const asteroidResourceLevelEnum = pgEnum("asteroid_resource_level", ASTEROID_RESOURCE_LEVELS);
export const ASTEROID_RESOURCE_KINDS = ["file", "link"] as const;
export const asteroidResourceKindEnum = pgEnum("asteroid_resource_kind", ASTEROID_RESOURCE_KINDS);

export const asteroidResources = pgTable("asteroid_resources", {
  id: uuid("id").primaryKey().defaultRandom(),
  categoryId: uuid("category_id").notNull(),
  campaignId: uuid("campaign_id"),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  level: asteroidResourceLevelEnum("level").notNull().default("basic"),
  kind: asteroidResourceKindEnum("kind").notNull(),
  filePath: text("file_path"),
  fileName: text("file_name"),
  mimeType: text("mime_type"),
  sizeBytes: bigint("size_bytes", { mode: "number" }),
  externalUrl: text("external_url"),
  coverPath: text("cover_path"),
  published: boolean("published").notNull().default(false),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  xpRuleKey: text("xp_rule_key"),
  createdBy: uuid("created_by"),
  ...timestamps,
});

export const asteroidResourceProgress = pgTable(
  "asteroid_resource_progress",
  {
    userId: uuid("user_id").notNull(),
    resourceId: uuid("resource_id").notNull(),
    firstAccessedAt: timestamp("first_accessed_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.resourceId] })],
);

export const asteroidXpRules = pgTable("asteroid_xp_rules", {
  key: text("key").primaryKey(),
  label: text("label").notNull(),
  points: integer("points").notNull(),
  requiresValidation: boolean("requires_validation").notNull().default(true),
  active: boolean("active").notNull().default(true),
  position: integer("position").notNull().default(0),
});

export const ASTEROID_ACTIVITY_STATUSES = ["pending", "validated", "rejected"] as const;
export const asteroidActivityStatusEnum = pgEnum("asteroid_activity_status", ASTEROID_ACTIVITY_STATUSES);

export const asteroidActivities = pgTable("asteroid_activities", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  campaignId: uuid("campaign_id"),
  ruleKey: text("rule_key").notNull(),
  description: text("description").notNull(),
  status: asteroidActivityStatusEnum("status").notNull().default("pending"),
  decidedBy: uuid("decided_by"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const asteroidXpTransactions = pgTable("asteroid_xp_transactions", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  userId: uuid("user_id").notNull(),
  points: integer("points").notNull(),
  ruleKey: text("rule_key"),
  campaignId: uuid("campaign_id"),
  source: text("source"),
  reason: text("reason").notNull(),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ASTEROID_ACHIEVEMENT_CRITERIA = [
  "training_completed",
  "campaigns_joined",
  "campaigns_validated",
  "detections_validated",
  "xp_total",
  "manual",
] as const;
export const asteroidAchievementCriterionEnum = pgEnum("asteroid_achievement_criterion", ASTEROID_ACHIEVEMENT_CRITERIA);

export const asteroidAchievements = pgTable("asteroid_achievements", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  icon: text("icon").notNull().default("medal"),
  criterion: asteroidAchievementCriterionEnum("criterion").notNull(),
  threshold: integer("threshold").notNull().default(1),
  position: integer("position").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const asteroidUserAchievements = pgTable(
  "asteroid_user_achievements",
  {
    userId: uuid("user_id").notNull(),
    achievementId: uuid("achievement_id").notNull(),
    awardedAt: timestamp("awarded_at", { withTimezone: true }).notNull().defaultNow(),
    awardedBy: uuid("awarded_by"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.achievementId] })],
);

export const asteroidMemberPrefs = pgTable("asteroid_member_prefs", {
  userId: uuid("user_id").primaryKey(),
  showInRanking: boolean("show_in_ranking").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const asteroidCertificateTemplates = pgTable("asteroid_certificate_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  body: text("body").notNull(),
  signerName: text("signer_name").notNull().default(""),
  signerRole: text("signer_role").notNull().default(""),
  showPartner: boolean("show_partner").notNull().default(true),
  partnerLine: text("partner_line").notNull(),
  isDefault: boolean("is_default").notNull().default(false),
  ...timestamps,
});

export const asteroidCertificates = pgTable("asteroid_certificates", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull(),
  participantId: uuid("participant_id").notNull(),
  holderName: text("holder_name").notNull(),
  campaignTitle: text("campaign_title").notNull(),
  periodLabel: text("period_label").notNull(),
  body: text("body").notNull(),
  signerName: text("signer_name").notNull().default(""),
  signerRole: text("signer_role").notNull().default(""),
  partnerLine: text("partner_line"),
  issuedBy: uuid("issued_by"),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedReason: text("revoked_reason"),
});
