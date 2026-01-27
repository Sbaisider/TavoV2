// src/db/schema.ts
import {
  pgTable,
  uuid,
  text,
  timestamp,
  uniqueIndex,
  index,
  boolean,
  integer,
  jsonb,
  pgEnum,
  numeric,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/* ---------- USERS ---------- */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    username: text("username").notNull(),
    passwordHash: text("password_hash").notNull(),

    isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow(),
    emailVerifiedAt: timestamp("email_verified_at"),

    // 2FA TOTP
    twoFactorEnabled: boolean("two_factor_enabled")
      .notNull()
      .default(false),
    twoFactorSecret: text("two_factor_secret"),
  },
  (t) => ({
    emailIdx: uniqueIndex("users_email_idx").on(t.email),
    userIdx: uniqueIndex("users_username_idx").on(t.username),
  })
);

/* ---------- TENANTS ---------- */
export const tenants = pgTable(
  "tenants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    createdAt: timestamp("created_at").defaultNow(),
    ownerUserId: uuid("owner_user_id").references(() => users.id),
    status: text("status").default("pending"),
    options: jsonb("options"), // { prDefaults: { enabled, policy } }
  },
  (t) => ({
    nameIdx: uniqueIndex("tenants_name_idx").on(t.name),
    slugIdx: uniqueIndex("tenants_slug_idx").on(t.slug),
  })
);

/* ---------- BRIDGE: USERS⇄TENANTS ---------- */
export const userTenants = pgTable(
  "user_tenants",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
  },
  (t) => ({
    pk: uniqueIndex("user_tenants_pk").on(t.userId, t.tenantId),
  })
);

/* ---------- ROLES ---------- */
export const roles = pgTable(
  "roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull(), // admin | staff | cambusa | tavoli ...
  },
  (t) => ({
    keyIdx: uniqueIndex("roles_key_idx").on(t.key),
  })
);

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
  },
  (t) => ({
    pk: uniqueIndex("user_roles_pk").on(t.userId, t.tenantId, t.roleId),
  })
);

/* ---------- TENANT MEMBERSHIPS (Simplified roles) ---------- */
export const tenantMemberships = pgTable(
  "tenant_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roles: text("roles").notNull().default("{}"), // Stored as PostgreSQL text array format: {role1,role2}
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    userTenantIdx: uniqueIndex("tenant_memberships_user_tenant_idx").on(t.userId, t.tenantId),
  })
);

/* ---------- EVENTS ---------- */
export const events = pgTable("events", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  title: text("title").notNull(), // Campo DB, mappato da name
  status: text("status").notNull().default("draft"),
  notes: text("notes"),
  date: timestamp("date").notNull(), // Mantenuto per retrocompatibilità, alias di startAt
  // Nuovi campi FASE 1
  description: text("description"), // max 500 (validazione Zod)
  eventType: text("event_type"), // enum: disco, live, dinner, private, other
  startAt: timestamp("start_at"), // Sostituisce date in futuro
  endAt: timestamp("end_at"),
  coverImage: text("cover_image"), // URL immagine
  // FASE 2: opzioni modulari come JSONB
  options: jsonb("options"), // { services: {...}, target: {...}, tables: {...} }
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
export const emailTokens = pgTable(
  "email_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    type: text("type").notNull(), // 'verify' | 'reset'
    expiresAt: timestamp("expires_at").notNull(),
    usedAt: timestamp("used_at"),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    tokenIdx: uniqueIndex("email_tokens_token_idx").on(t.token),
  })
);

/* ---------- AUDIT LOGS ---------- */
export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at").defaultNow(),
  userId: uuid("user_id").references(() => users.id),
  action: text("action").notNull(),
  ip: text("ip"),
  targetTenantId: uuid("target_tenant_id").references(() => tenants.id),
  details: text("details"),
});

/* ---------- ORDERS ---------- */
export const orders = pgTable("orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }), // nullable per ordini anonimi
  eventId: uuid("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"), // pending | paid | cancelled | expired
  totalCents: integer("total_cents").notNull(),
  currency: text("currency").notNull().default("EUR"),
  stripeCheckoutSessionId: text("stripe_checkout_session_id"), // unique nullable
  stripePaymentIntentId: text("stripe_payment_intent_id"), // nullable
  createdAt: timestamp("created_at").defaultNow(),
  paidAt: timestamp("paid_at"), // nullable
}, (t) => ({
  sessionIdIdx: uniqueIndex("orders_stripe_session_id_idx").on(t.stripeCheckoutSessionId),
}));

/* ---------- ORDER ITEMS ---------- */
export const orderItems = pgTable("order_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  ticketTypeId: text("ticket_type_id").notNull(), // UUID come text (tabella ticket_types potrebbe non esistere ancora)
  quantity: integer("quantity").notNull(),
  priceCents: integer("price_cents").notNull(), // prezzo unitario al momento dell'ordine
  currency: text("currency").notNull().default("EUR"),
  createdAt: timestamp("created_at").defaultNow(),
});

/* ---------- TICKET ISSUES ---------- */
export const ticketIssues = pgTable(
  "ticket_issues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    ticketTypeId: text("ticket_type_id").notNull(), // ID interno del ticket definito in events.options.tickets
    channel: text("channel").notNull(), // "boxoffice" | "physical_presale" | "online"
    status: text("status").notNull().default("issued"), // "issued" | "void" | "refunded" | "checked_in"
    priceCents: integer("price_cents").notNull(),
    currency: text("currency").notNull().default("EUR"),
    quantity: integer("quantity").notNull().default(1),
    issuedAt: timestamp("issued_at").notNull().defaultNow(),
    issuedByUserId: uuid("issued_by_user_id").references(() => users.id, { onDelete: "set null" }), // staff che emette
    paymentMethod: text("payment_method"), // nullable: "cash" | "card" | "other" | null
    fiscalSnapshot: jsonb("fiscal_snapshot"), // nullable: dati fiscali al momento dell'emissione
    qrToken: text("qr_token"), // nullable UNIQUE: solo per online
    printedAt: timestamp("printed_at"), // nullable
    checkinAt: timestamp("checkin_at"), // nullable
    metadata: jsonb("metadata"), // nullable
  },
  (t) => ({
    // Indice su (tenant_id, event_id)
    tenantEventIdx: index("ticket_issues_tenant_event_idx").on(t.tenantId, t.eventId),
    // Indice su issued_at
    issuedAtIdx: index("ticket_issues_issued_at_idx").on(t.issuedAt),
    // Nota: Indice unique parziale su qr_token (WHERE qr_token IS NOT NULL) 
    // viene aggiunto manualmente nella migrazione SQL perché Drizzle non supporta WHERE clause
  })
);

/* ---------- MAGAZZINO: PRODUCTS ---------- */
export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    sku: text("sku"), // nullable: codice SKU opzionale
    name: text("name").notNull(),
    unit: text("unit").notNull(), // "bottle" | "pcs" | "kg"
    category: text("category"), // nullable: categoria prodotto
    barcode: text("barcode"), // nullable: codice a barre
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    tenantSkuIdx: uniqueIndex("products_tenant_sku_idx").on(t.tenantId, t.sku).where(sql`${t.sku} IS NOT NULL`),
    tenantBarcodeIdx: uniqueIndex("products_tenant_barcode_idx").on(t.tenantId, t.barcode).where(sql`${t.barcode} IS NOT NULL`),
    tenantIdx: index("products_tenant_idx").on(t.tenantId),
  })
);

/* ---------- MAGAZZINO: STOCK LOCATIONS ---------- */
export const stockLocations = pgTable(
  "stock_locations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // es: "Magazzino Centrale"
    type: text("type").notNull().default("warehouse"), // "warehouse" | "bar" | "other"
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    tenantIdx: index("stock_locations_tenant_idx").on(t.tenantId),
  })
);

/* ---------- MAGAZZINO: STOCK BALANCES ---------- */
export const stockBalances = pgTable(
  "stock_balances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    locationId: uuid("location_id")
      .notNull()
      .references(() => stockLocations.id, { onDelete: "cascade" }),
    qty: numeric("qty").notNull().default("0"), // quantità in stock (numeric per precisione)
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => ({
    // Unique constraint: un prodotto può avere una sola giacenza per location
    productLocationIdx: uniqueIndex("stock_balances_product_location_idx").on(t.productId, t.locationId),
    tenantIdx: index("stock_balances_tenant_idx").on(t.tenantId),
    locationIdx: index("stock_balances_location_idx").on(t.locationId),
  })
);

/* ---------- MAGAZZINO: STOCK MOVES ---------- */
export const stockMoves = pgTable(
  "stock_moves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    fromLocationId: uuid("from_location_id").references(() => stockLocations.id, { onDelete: "set null" }), // nullable: null per carichi
    toLocationId: uuid("to_location_id").references(() => stockLocations.id, { onDelete: "set null" }), // nullable: null per scarichi/rettifiche negative
    qty: numeric("qty").notNull(), // quantità positiva (sempre)
    reason: text("reason").notNull(), // "load" | "adjust" | "transfer"
    note: text("note"), // nullable: nota opzionale
    createdAt: timestamp("created_at").defaultNow(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }), // nullable: utente che ha creato il movimento
  },
  (t) => ({
    tenantIdx: index("stock_moves_tenant_idx").on(t.tenantId),
    productIdx: index("stock_moves_product_idx").on(t.productId),
    createdAtIdx: index("stock_moves_created_at_idx").on(t.createdAt),
  })
);
