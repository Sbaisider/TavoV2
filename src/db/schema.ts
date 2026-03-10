import { sqliteTable, text, integer, primaryKey } from "drizzle-orm/sqlite-core";

// --- Users & tenants ---

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  phone: text("phone"),
  createdAt: text("created_at").notNull(),
  disabledAt: text("disabled_at"),
  // Email verification
  emailVerifiedAt: integer("email_verified_at"),
  emailVerifyTokenHash: text("email_verify_token_hash"),
  emailVerifyTokenExpiresAt: integer("email_verify_token_expires_at"),
  // 2FA TOTP
  totpEnabled: integer("totp_enabled", { mode: "boolean" }).notNull().default(false),
  totpSecretEnc: text("totp_secret_enc"),
  totpVerifiedAt: integer("totp_verified_at"),
  // Lockout
  failedLoginCount: integer("failed_login_count").notNull().default(0),
  lockedUntil: integer("locked_until"),
  lastLoginAt: integer("last_login_at"),
});

export const pendingUsers = sqliteTable("pending_users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const emailVerificationTokens = sqliteTable("email_verification_tokens", {
  id: text("id").primaryKey(),
  pendingUserId: text("pending_user_id")
    .notNull()
    .references(() => pendingUsers.id),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
  usedAt: integer("used_at"),
  createdAt: integer("created_at").notNull(),
});

export const tenants = sqliteTable("tenants", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  type: text("type", { enum: ["club", "personal"] }).notNull(),
  status: text("status", { enum: ["active", "suspended"] }).notNull(),
  plan: text("plan").notNull(),
  createdAt: text("created_at").notNull(),
});

export const locations = sqliteTable("locations", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  name: text("name").notNull(),
  timezone: text("timezone").notNull(),
  address: text("address"),
  settingsJson: text("settings_json"),
  createdAt: text("created_at").notNull(),
});

export const memberships = sqliteTable("memberships", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  userId: text("user_id").notNull().references(() => users.id),
  role: text("role", {
    enum: ["owner", "admin", "manager", "staff", "cambusa", "pr", "customer"],
  }).notNull(),
  scopeType: text("scope_type", { enum: ["ALL", "LIMITED"] }).notNull(),
  scopeLocationIdsJson: text("scope_location_ids_json"),
  createdAt: text("created_at").notNull(),
  revokedAt: text("revoked_at"),
});

// --- Public club profiles ---

export const publicClubProfiles = sqliteTable("public_club_profiles", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().unique().references(() => tenants.id),
  slug: text("slug").notNull().unique(),
  displayName: text("display_name").notNull(),
  logoAssetId: text("logo_asset_id"),
  isPublished: integer("is_published", { mode: "boolean" }).notNull(),
  createdAt: text("created_at").notNull(),
});

// --- Events & PR lists ---

export const events = sqliteTable("events", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  locationId: text("location_id").notNull().references(() => locations.id),
  name: text("name").notNull(),
  dateStart: text("date_start").notNull(),
  dateEnd: text("date_end").notNull(),
  status: text("status", {
    enum: ["draft", "open", "closed", "cancelled"],
  }).notNull(),
  visibility: text("visibility", {
    enum: ["PUBLIC", "UNLISTED", "PRIVATE"],
  }).notNull(),
  publicUrlToken: text("public_url_token"),
  currency: text("currency").notNull(),
  createdAt: text("created_at").notNull(),
});

export const prLists = sqliteTable("pr_lists", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  locationId: text("location_id").notNull().references(() => locations.id),
  eventId: text("event_id").notNull().references(() => events.id),
  name: text("name").notNull(),
  visibility: text("visibility", {
    enum: ["PUBLIC", "LINK_ONLY", "STAFF_ONLY"],
  }).notNull(),
  createdAt: text("created_at").notNull(),
});

export const prListEntries = sqliteTable("pr_list_entries", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  eventId: text("event_id").notNull().references(() => events.id),
  prListId: text("pr_list_id").notNull().references(() => prLists.id),
  userId: text("user_id").references(() => users.id),
  guestName: text("guest_name"),
  pax: integer("pax").notNull(),
  status: text("status", {
    enum: ["REQUESTED", "APPROVED", "REJECTED", "CHECKED_IN", "CANCELLED"],
  }).notNull(),
  createdAt: text("created_at").notNull(),
});

// --- Access requests ---

export const pendingSignups = sqliteTable("pending_signups", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
  createdAt: integer("created_at").notNull(),
  consumedAt: integer("consumed_at"),
});

// --- Access requests ---

export const accessRequests = sqliteTable("access_requests", {
  id: text("id").primaryKey(),
  type: text("type", { enum: ["AFFILIATE_CLUB", "JOIN_CLUB"] }).notNull(),
  status: text("status", {
    enum: ["PENDING", "APPROVED", "REJECTED", "CANCELLED"],
  }).notNull(),
  requestedByUserId: text("requested_by_user_id")
    .notNull()
    .references(() => users.id),
  targetTenantId: text("target_tenant_id").references(() => tenants.id),
  requestedRole: text("requested_role"),
  requestedScopeJson: text("requested_scope_json"),
  clubName: text("club_name"),
  city: text("city"),
  address: text("address"),
  instagram: text("instagram"),
  contactPhone: text("contact_phone"),
  noteFromUser: text("note_from_user"),
  noteFromAdmin: text("note_from_admin"),
  createdAt: text("created_at").notNull(),
  reviewedAt: text("reviewed_at"),
  reviewedByUserId: text("reviewed_by_user_id").references(() => users.id),
});

// --- Platform admin (console/admin/* access) ---

export const platformAdmins = sqliteTable("platform_admins", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
});

// --- Invites (email-nominative, tokenHash, maxUses=1) ---

export const invites = sqliteTable("invites", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  email: text("email").notNull(),
  role: text("role", {
    enum: ["owner", "admin", "manager", "staff", "cambusa", "pr", "customer"],
  }).notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
  maxUses: integer("max_uses").notNull().default(1),
  usesCount: integer("uses_count").notNull().default(0),
  revokedAt: integer("revoked_at"),
  createdAt: integer("created_at").notNull(),
  createdByUserId: text("created_by_user_id")
    .notNull()
    .references(() => users.id),
});

// --- Audit log ---

export const authChallenges = sqliteTable("auth_challenges", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  type: text("type").notNull(),
  expiresAt: integer("expires_at").notNull(),
  consumedAt: integer("consumed_at"),
  createdAt: integer("created_at").notNull(),
});

// --- Audit log ---

export const auditLog = sqliteTable("audit_log", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").references(() => tenants.id),
  actorUserId: text("actor_user_id").references(() => users.id),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  metaJson: text("meta_json"),
  createdAt: text("created_at").notNull(),
});

// Types for use in services
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Tenant = typeof tenants.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;
export type Location = typeof locations.$inferSelect;
export type NewLocation = typeof locations.$inferInsert;
export type Membership = typeof memberships.$inferSelect;
export type NewMembership = typeof memberships.$inferInsert;
export type PublicClubProfile = typeof publicClubProfiles.$inferSelect;
export type Event = typeof events.$inferSelect;
export type PrList = typeof prLists.$inferSelect;
export type PrListEntry = typeof prListEntries.$inferSelect;
export type AccessRequest = typeof accessRequests.$inferSelect;
export type NewAccessRequest = typeof accessRequests.$inferInsert;
export type PlatformAdmin = typeof platformAdmins.$inferSelect;
export type NewPlatformAdmin = typeof platformAdmins.$inferInsert;
export type Invite = typeof invites.$inferSelect;
export type NewInvite = typeof invites.$inferInsert;
export type NewAuthChallenge = typeof authChallenges.$inferInsert;
export type AuthChallenge = typeof authChallenges.$inferSelect;
export type PendingUser = typeof pendingUsers.$inferSelect;
export type NewPendingUser = typeof pendingUsers.$inferInsert;
export type EmailVerificationToken = typeof emailVerificationTokens.$inferSelect;
export type NewEmailVerificationToken = typeof emailVerificationTokens.$inferInsert;
export type PendingSignup = typeof pendingSignups.$inferSelect;
export type NewPendingSignup = typeof pendingSignups.$inferInsert;
export type AuditLogEntry = typeof auditLog.$inferInsert;
