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
  primaryKey,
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
    sku: text("sku"),
    name: text("name").notNull(),
    normalizedName: text("normalized_name"),
    unit: text("unit").notNull(), // "bottle" | "pcs" | "kg"
    category: text("category"),
    barcode: text("barcode"),
    volumeMl: integer("volume_ml"),
    brand: text("brand"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    tenantSkuIdx: uniqueIndex("products_tenant_sku_idx").on(t.tenantId, t.sku).where(sql`${t.sku} IS NOT NULL`),
    tenantBarcodeIdx: uniqueIndex("products_tenant_barcode_idx").on(t.tenantId, t.barcode).where(sql`${t.barcode} IS NOT NULL`),
    tenantNormalizedNameIdx: uniqueIndex("products_tenant_normalized_name_idx").on(t.tenantId, t.normalizedName).where(sql`${t.normalizedName} IS NOT NULL`),
    tenantIdx: index("products_tenant_idx").on(t.tenantId),
  })
);

/* ---------- MAGAZZINO: PRODUCT ALIASES ---------- */
export const productAliases = pgTable(
  "product_aliases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    aliasNormalized: text("alias_normalized").notNull(),
    aliasRaw: text("alias_raw").notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    tenantAliasIdx: uniqueIndex("product_aliases_tenant_alias_idx").on(t.tenantId, t.aliasNormalized),
    productIdx: index("product_aliases_product_idx").on(t.productId),
  })
);

/* ---------- MAGAZZINO: SUPPLIERS ---------- */
export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    vat: text("vat"),
    email: text("email"),
    phone: text("phone"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    tenantIdx: index("suppliers_tenant_idx").on(t.tenantId),
  })
);

/* ---------- MAGAZZINO: PURCHASE DOCS ---------- */
export const purchaseDocs = pgTable(
  "purchase_docs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "cascade" }),
    docType: text("doc_type").notNull(), // 'BOLLA' | 'FATTURA'
    docNumber: text("doc_number").notNull(),
    docDate: timestamp("doc_date", { mode: "date" }).notNull(),
    currency: text("currency").notNull().default("EUR"),
    note: text("note"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    tenantSupplierDocIdx: uniqueIndex("purchase_docs_tenant_supplier_doc_idx").on(t.tenantId, t.supplierId, t.docNumber),
    supplierIdx: index("purchase_docs_supplier_idx").on(t.supplierId),
  })
);

/* ---------- MAGAZZINO: PURCHASE LINES ---------- */
export const purchaseLines = pgTable(
  "purchase_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    purchaseDocId: uuid("purchase_doc_id")
      .notNull()
      .references(() => purchaseDocs.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    qty: integer("qty").notNull(),
    unitCostCents: integer("unit_cost_cents").notNull().default(0),
    refundPct: integer("refund_pct").notNull().default(0),
    vatPct: integer("vat_pct"),
    note: text("note"),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    docIdx: index("purchase_lines_doc_idx").on(t.purchaseDocId),
  })
);

/* ---------- MAGAZZINO: SEASONS ---------- */
export const seasons = pgTable(
  "seasons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    startDate: timestamp("start_date", { mode: "date" }).notNull(),
    endDate: timestamp("end_date", { mode: "date" }).notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    tenantNameIdx: uniqueIndex("seasons_tenant_name_idx").on(t.tenantId, t.name),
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
    isDefault: boolean("is_default").notNull().default(false), // un solo warehouse default per tenant
    active: boolean("active").notNull().default(true), // per bar: disattiva senza eliminare
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    tenantIdx: index("stock_locations_tenant_idx").on(t.tenantId),
  })
);

/* ---------- IDEMPOTENCY KEYS ---------- */
export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    route: text("route").notNull(),
    key: text("key").notNull(),
    requestHash: text("request_hash"),
    responseStatus: integer("response_status").notNull(),
    responseBody: jsonb("response_body").notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    tenantRouteKeyIdx: uniqueIndex("idempotency_keys_tenant_route_key_idx").on(t.tenantId, t.route, t.key),
  })
);

/* ---------- BAR: ASSORTIMENTO PRODOTTI PER BAR ---------- */
export const barProductAssortment = pgTable(
  "bar_product_assortment",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    barLocationId: uuid("bar_location_id")
      .notNull()
      .references(() => stockLocations.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.tenantId, t.barLocationId, t.productId] }),
    barIdx: index("bar_product_assortment_bar_idx").on(t.barLocationId),
    tenantIdx: index("bar_product_assortment_tenant_idx").on(t.tenantId),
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
    fromLocationId: uuid("from_location_id").references(() => stockLocations.id, { onDelete: "set null" }),
    toLocationId: uuid("to_location_id").references(() => stockLocations.id, { onDelete: "set null" }),
    qty: numeric("qty").notNull(),
    reason: text("reason").notNull(),
    note: text("note"),
    purchaseDocId: uuid("purchase_doc_id").references(() => purchaseDocs.id, { onDelete: "set null" }),
    purchaseLineId: uuid("purchase_line_id").references(() => purchaseLines.id, { onDelete: "set null" }),
    idempotencyKey: text("idempotency_key"),
    occurredAt: timestamp("occurred_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => ({
    tenantIdx: index("stock_moves_tenant_idx").on(t.tenantId),
    productIdx: index("stock_moves_product_idx").on(t.productId),
    createdAtIdx: index("stock_moves_created_at_idx").on(t.createdAt),
    purchaseDocIdx: index("stock_moves_purchase_doc_idx").on(t.purchaseDocId),
  })
);

/* ---------- TENANT FEATURES (feature flags per tenant) ---------- */
export const tenantFeatures = pgTable(
  "tenant_features",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    featureKey: text("feature_key").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => ({
    tenantFeatureIdx: uniqueIndex("tenant_features_tenant_key_idx").on(
      t.tenantId,
      t.featureKey
    ),
  })
);

/* ---------- FLOORPLANS (piantina tavoli per tenant) — SQLite-compatible: dataJson TEXT ---------- */
export const floorplans = pgTable(
  "floorplans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    mapWidth: integer("map_width").notNull().default(850),
    mapHeight: integer("map_height").notNull().default(700),
    dataJson: text("data_json").notNull(),
    version: integer("version").notNull().default(1),
    isSaved: boolean("is_saved").notNull().default(false),
    savedAt: timestamp("saved_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
    deletedAt: timestamp("deleted_at"),
  },
  (t) => ({
    tenantIdx: index("floorplans_tenant_idx").on(t.tenantId),
    deletedAtIdx: index("floorplans_deleted_at_idx").on(t.deletedAt),
  })
);

/* ---------- AUDIT LOG (tenant-scoped, actor from auth) ---------- */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    beforeJson: text("before_json"),
    afterJson: text("after_json"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({
    tenantIdx: index("audit_log_tenant_idx").on(t.tenantId),
    entityIdx: index("audit_log_entity_idx").on(t.entityType, t.entityId),
    createdAtIdx: index("audit_log_created_at_idx").on(t.createdAt),
  })
);
