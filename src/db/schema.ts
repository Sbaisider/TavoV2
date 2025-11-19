import { pgTable, uuid, text, timestamp, uniqueIndex, boolean } from "drizzle-orm/pg-core";

/* ---------- TENANTS ---------- */
export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, t => ({
  nameIdx: uniqueIndex("tenants_name_idx").on(t.name),
  slugIdx: uniqueIndex("tenants_slug_idx").on(t.slug),
}));

/* ---------- USERS ---------- */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  username: text("username").notNull(),
  passwordHash: text("password_hash").notNull(),
  isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
  emailVerifiedAt: timestamp("email_verified_at"),
}, t => ({
  emailIdx: uniqueIndex("users_email_idx").on(t.email),
  userIdx: uniqueIndex("users_username_idx").on(t.username),
}));

/* ---------- BRIDGE: USERS⇄TENANTS ---------- */
export const userTenants = pgTable("user_tenants", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
}, t => ({
  pk: uniqueIndex("user_tenants_pk").on(t.userId, t.tenantId)
}));

/* ---------- ROLES ---------- */
export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull(),  // admin | staff | cambusa | tavoli
}, t => ({
  keyIdx: uniqueIndex("roles_key_idx").on(t.key)
}));

export const userRoles = pgTable("user_roles", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
}, t => ({
  pk: uniqueIndex("user_roles_pk").on(t.userId, t.tenantId, t.roleId)
}));

/* ---------- EVENTS ---------- */
export const events = pgTable("events", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  status: text("status").notNull().default("draft"),
  notes: text("notes"),
  date: timestamp("date").notNull()
});

/* ---------- LEADS ---------- */
export const leads = pgTable("leads", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  message: text("message").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

/* ---------- EMAIL TOKENS (verify / reset) ---------- */
export const emailTokens = pgTable("email_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull(),
  type: text("type").notNull(), // 'verify' | 'reset'
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").defaultNow(),
}, t => ({
  tokenIdx: uniqueIndex("email_tokens_token_idx").on(t.token),
}));
