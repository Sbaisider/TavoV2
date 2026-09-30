import { sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/sqlite-core";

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
  // Marketing opt-in (timestamp del consenso; null = mai optato).
  // Revoca: si setta a null. Audit del cambio: tabella audit_log.
  marketingOptInAt: integer("marketing_opt_in_at"),
  // Session revocation (stateless JWT): le sessioni con iat (ms) < tokensValidAfter
  // sono rifiutate dai guard node-side. Bumpato su reset/cambio password,
  // disabilitazione 2FA e cancellazione account → invalida i cookie già emessi.
  tokensValidAfter: integer("tokens_valid_after").notNull().default(0),
  // 2FA replay prevention: ultimo timestep TOTP (epoch/30s) consumato con successo.
  // Un codice il cui step <= lastTotpStep viene rifiutato (no riuso nello stesso step).
  lastTotpStep: integer("last_totp_step"),
  // Tipo account (migration 0059): 'email' = utente standard (login email/password/OAuth);
  // 'pin' = operatore staff su dispositivo condiviso (login solo via PIN sul kiosk, email
  // sintetica non utilizzabile, passwordHash sentinella). Vedi devices + pin-auth.
  accountType: text("account_type", { enum: ["email", "pin"] }).notNull().default("email"),
  // Hash bcrypt del PIN operatore (solo account_type='pin'; null per gli account email).
  pinHash: text("pin_hash"),
});

export const pendingUsers = sqliteTable("pending_users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  createdAt: integer("created_at").notNull(),
  /** Marketing opt-in espresso al signup (booleano 0/1). Propagato all'utente dopo verifica email. */
  marketingOptIn: integer("marketing_opt_in", { mode: "boolean" }).notNull().default(false),
});

export const emailVerificationTokens = sqliteTable("email_verification_tokens", {
  id: text("id").primaryKey(),
  pendingUserId: text("pending_user_id")
    .notNull()
    .references(() => pendingUsers.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
  usedAt: integer("used_at"),
  createdAt: integer("created_at")
    .notNull()
    .default(sql`(strftime('%s','now') * 1000)`),
});

export const tenants = sqliteTable("tenants", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique().default(""),
  type: text("type", { enum: ["club", "personal"] }).notNull().default("club"),
  /**
   * Ciclo di vita del tenant (TS-1.1). Esteso oltre active/suspended a livello
   * applicativo (la colonna SQLite non ha CHECK): trial → active → past_due →
   * suspended → cancelled. suspended = 423 TENANT_SUSPENDED su tutte le API.
   */
  status: text("status", {
    enum: ["trial", "active", "past_due", "suspended", "cancelled"],
  }).notNull(),
  /** Riferimento logico a plans.code (da TS-1.1; FK applicativa, non fisica). */
  plan: text("plan").notNull(),
  createdAt: text("created_at").notNull(),
});

export const locations = sqliteTable(
  "locations",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    name: text("name").notNull(),
    slug: text("slug").notNull().default(""),
    kind: text("kind"),
    timezone: text("timezone").notNull(),
    address: text("address"),
    settingsJson: text("settings_json"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull().default(""),
  },
  (table) => ({
    tenantNameUdx: uniqueIndex("locations_tenant_name_unique").on(table.tenantId, table.name),
  })
);

/** Zone operative configurabili per sede (prenotazioni tavoli sede). */
export const locationZones = sqliteTable(
  "location_zones",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    locationId: text("location_id")
      .notNull()
      .references(() => locations.id),
    name: text("name").notNull(),
    sortOrder: integer("sort_order", { mode: "number" }).notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    locationNameUdx: uniqueIndex("location_zones_location_id_name_uidx").on(table.locationId, table.name),
  })
);

// --- Global reusable floorplan documents (no tenant/location). Assignment: floorplan_assignments. ---
export const globalFloorplanLayouts = sqliteTable("global_floorplan_layouts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** JSON: FloorPlanDocument (see docs/FLOORPLAN_TEMPLATE_LOGIC.md). */
  data: text("data").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const floorplanAssignments = sqliteTable(
  "floorplan_assignments",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id),
    locationId: text("location_id")
      .notNull()
      .references(() => locations.id),
    layoutId: text("layout_id").references(() => globalFloorplanLayouts.id),
    sourceLayoutId: text("source_layout_id").references(() => globalFloorplanLayouts.id),
    sourceLayoutUpdatedAt: text("source_layout_updated_at"),
    materializedFloorplanId: text("materialized_floorplan_id").references(() => floorplans.id),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(false),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    // Multi-piantina (0065): una assegnazione per (sede, layout) → una stanza per layout.
    tenantLocationLayoutUdx: uniqueIndex("floorplan_assignments_tenant_location_layout_uidx").on(
      table.tenantId,
      table.locationId,
      table.layoutId
    ),
  })
);

// Platform-admin floorplan templates (structure-only, no tenant). Defined before floorplans (FK).
export const floorplanTemplates = sqliteTable("floorplan_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  status: text("status", { enum: ["draft", "active"] }).notNull(),
  canvasW: integer("canvas_w").notNull(),
  canvasH: integer("canvas_h").notNull(),
  documentJson: text("document_json").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const floorplans = sqliteTable("floorplans", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  locationId: text("location_id").notNull().references(() => locations.id),
  /** Set when floorplan is created by platform-admin assignment from a template. When a club later duplicates this floorplan, the duplicate must have source_template_id cleared (fully independent copy). */
  sourceTemplateId: text("source_template_id").references(() => floorplanTemplates.id),
  name: text("name").notNull(),
  version: text("version").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  backgroundImage: text("background_image"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const floorplanObjects = sqliteTable("floorplan_objects", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  floorplanId: text("floorplan_id").notNull().references(() => floorplans.id),
  /** Type: structural (LABEL,RECT,ELLIPSE,POLYGON) from template — read-only for club; or operational (TABLE,LABEL,OBSTACLE_RECT) added by club. Vocabolario storico in docs (ex src/lib/floorplan-types.ts, rimosso in TS-0.3). */
  type: text("type").notNull(),
  /** If true, object is template-derived structural base: visible but not editable/movable/deletable by club. If false, club-added operational object. */
  isLocked: integer("is_locked", { mode: "boolean" }).notNull().default(false),
  x: integer("x").notNull(),
  y: integer("y").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  rotation: integer("rotation").notNull().default(0),
  label: text("label"),
  metaJson: text("meta_json"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const venueTables = sqliteTable(
  "venue_tables",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    /** Sede del tavolo; null = tavolo di club non legato a una sede. */
    locationId: text("location_id").references(() => locations.id),
    /** Opzionale: piantina su cui il tavolo è posizionato (layer premium). */
    floorplanId: text("floorplan_id").references(() => floorplans.id),
    floorplanObjectId: text("floorplan_object_id").references(() => floorplanObjects.id),
    code: text("code").notNull(),
    name: text("name"),
    capacity: integer("capacity"),
    zone: text("zone"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    /** structural = anagrafica sede; live_event = creato durante una serata (non elencato in Tavoli generale). */
    tableKind: text("table_kind", { enum: ["structural", "live_event"] })
      .notNull()
      .default("structural"),
    /** Serata per cui è stato creato un tavolo `live_event`; null per tavoli strutturali. */
    createdForEventId: text("created_for_event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    tenantLocationIdx: index("venue_tables_tenant_location_idx").on(table.tenantId, table.locationId),
    floorplanIdIdx: index("venue_tables_floorplan_id_idx").on(table.floorplanId),
  })
);

export const memberships = sqliteTable("memberships", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  userId: text("user_id").notNull().references(() => users.id),
  role: text("role", {
    enum: ["owner", "admin", "manager", "staff", "cambusa", "cassa", "pr", "customer"],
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

export const formats = sqliteTable(
  "formats",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    name: text("name").notNull(),
    description: text("description"),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    tenantNameUnique: uniqueIndex("formats_tenant_name_unique").on(table.tenantId, table.name),
  })
);

export const events = sqliteTable(
  "events",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    formatId: text("format_id").references(() => formats.id, { onDelete: "set null" }),
    locationId: text("location_id").notNull().references(() => locations.id),
    name: text("name").notNull(),
    dateStart: text("date_start").notNull(),
    dateEnd: text("date_end").notNull(),
    status: text("status", {
      enum: ["draft", "scheduled", "open", "closed", "cancelled"],
    }).notNull(),
    visibility: text("visibility", {
      enum: ["PUBLIC", "UNLISTED", "PRIVATE"],
    }).notNull(),
    publicUrlToken: text("public_url_token"),
    currency: text("currency").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    /**
     * Una sola serata `open` per club (migration 0010). Indice UNIQUE parziale:
     * dichiarato qui per togliere il drift schema↔DB (prima esisteva solo nel
     * file di migration e nel DB live). transitionEventStatus cattura la
     * violazione → OPEN_EVENT_CONFLICT.
     */
    oneOpenPerTenant: uniqueIndex("events_one_open_per_tenant")
      .on(table.tenantId)
      .where(sql`${table.status} = 'open'`),
  })
);

export const prLists = sqliteTable(
  "pr_lists",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    locationId: text("location_id").notNull().references(() => locations.id),
    eventId: text("event_id").notNull().references(() => events.id),
    name: text("name").notNull(),
    visibility: text("visibility", {
      enum: ["PUBLIC", "LINK_ONLY", "STAFF_ONLY"],
    }).notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    tenantEventIdx: index("pr_lists_tenant_event_idx").on(table.tenantId, table.eventId),
  })
);

export const prListEntries = sqliteTable(
  "pr_list_entries",
  {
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
    /**
     * Codice ingresso (migration 0053): 8 char Crockford base32, univoco globale.
     * Generato all'approvazione (o lazy alla prima richiesta QR del cliente).
     * La cassa fa check-in cercando per codice. NULL = mai generato.
     */
    checkinCode: text("checkin_code"),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    checkinCodeUdx: uniqueIndex("pr_list_entries_checkin_code_uidx")
      .on(table.checkinCode)
      .where(sql`${table.checkinCode} IS NOT NULL`),
    listStatusIdx: index("pr_list_entries_list_status_idx").on(table.prListId, table.status),
    tenantEventIdx: index("pr_list_entries_tenant_event_idx").on(table.tenantId, table.eventId),
  })
);

// --- Event operational: table reservations (per event, not club config) ---

export const tableReservations = sqliteTable(
  "table_reservations",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    eventId: text("event_id").notNull().references(() => events.id),
    venueTableId: text("venue_table_id").notNull().references(() => venueTables.id),
    /** Snapshot su riga prenotazione (export/audit). Per la serata il nome operativo è solo `event_table_live.guest_name`. */
    guestName: text("guest_name"),
    pax: integer("pax").notNull().default(0),
    status: text("status", {
      enum: ["RESERVED", "SEATED", "CANCELLED", "NO_SHOW"],
    }).notNull().default("RESERVED"),
    notes: text("notes"),
    /** Nome PR (testo libero; collegamento account PR in futuro). */
    prName: text("pr_name"),
    /** Zona indicata per la prenotazione (testo libero). */
    zone: text("zone"),
    /** JSON: array di lunghezza `pax`, valori "carta" | "contanti" per ogni pax. */
    paxPaymentJson: text("pax_payment_json"),
    /** JSON: array di lunghezza `pax`, importo pagato da ogni pax (numero ≥ 0, EUR). */
    paxPricesJson: text("pax_prices_json"),
    /** JSON: array di lunghezza `pax`, true se il pax ha già pagato (incassato). */
    paxPaidJson: text("pax_paid_json"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    eventIdIdx: index("table_reservations_event_id_idx").on(table.eventId),
  })
);

// --- Catalogo prodotti + Magazzino MVP (Step 15, 2026-05-17) ---
// Naming: in DB `warehouse_*` per evitare conflitto con `location_zones` (zone tavoli);
// in UI il modulo si chiama "Magazzino". Vedi `cambusa-spec.md` → Amendment 2026-05-17.

/** Catalogo prodotti per tenant. Soft archive via `active=0`, mai DELETE hard. */
export const products = sqliteTable(
  "products",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    name: text("name").notNull(),
    /** Categoria libera: "bottiglie", "shot", "ingressi", "extra"… */
    category: text("category").notNull(),
    /** Prezzo al pubblico in centesimi (IVA inclusa, non modellata separatamente). */
    defaultPriceCents: integer("default_price_cents").notNull(),
    /** Descrizione cliente-facing (visibile in UI ordine). Aggiunto 2026-05-17 (migration 0044). */
    description: text("description"),
    /** Litraggio/formato testo libero: "0.7L", "1.5L", "750ml", "33cl", "shot 4cl"… */
    volumeLabel: text("volume_label"),
    /**
     * Pezzi per cassa/cartone (opzionale). NULL = prodotto singolo (× 1). N>0 = quando
     * arriva una bolla in CT, totale pezzi = quantity × pack_size. Migration 0048
     * (2026-05-19). Esempio: Red Bull 25cl pack_size=24 → "10 CT" in bolla = 240 lattine.
     */
    packSize: integer("pack_size"),
    /** Note solo gestionali, non visibili in UI cameriere. */
    notes: text("notes"),
    /** Path relativo immagine prodotto (filesystem locale: /uploads/products/<uuid>.webp). */
    imageUrl: text("image_url"),
    /** Soft archive: 1 = visibile, 0 = archiviato (mantenuto per integrità storico ordini). */
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    /**
     * Visibilità in menù (Ondata 2B, migration 0051, 2026-06-02). Decisione Modello A:
     * il prodotto è anche la voce di menù. 0 (default) = non visibile al cameriere;
     * 1 = appare nel composer ordini per le zone con stock. L'owner sceglie
     * esplicitamente cosa esporre dalla pagina /menu.
     */
    menuVisible: integer("menu_visible", { mode: "boolean" }).notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    tenantIdx: index("products_tenant_id_idx").on(table.tenantId),
    tenantActiveIdx: index("products_tenant_active_idx").on(table.tenantId, table.active),
    tenantMenuVisibleIdx: index("products_menu_visible_idx")
      .on(table.tenantId, table.menuVisible)
      .where(sql`${table.active} = 1`),
    priceCheck: check("products_default_price_cents_check", sql`${table.defaultPriceCents} >= 0`),
    activeCheck: check("products_active_check", sql`${table.active} IN (0, 1)`),
  })
);

export type Product = typeof products.$inferSelect;

/**
 * Menù di vendita (migration 0052, Ondata 2C 2026-06-02).
 *
 * Modello B: ogni tenant ha N menù, 1 solo attivo per tenant (enforced via partial
 * unique index in SQL). Soft archive via `archived_at`: un menù archiviato non si
 * può attivare ma resta in DB. Il composer ordini legge SOLO il menù attivo.
 *
 * Il name è univoco per tenant tra i menù non archiviati (l'archivio non blocca
 * la creazione di un nuovo "Serata Normale").
 */
export const menus = sqliteTable(
  "menus",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    name: text("name").notNull(),
    description: text("description"),
    /** 1 = menù attivo per il composer. Solo 1 attivo per tenant. */
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(false),
    /** ISO timestamp se archiviato. NULL = attivabile. Soft delete. */
    archivedAt: text("archived_at"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    tenantIdx: index("menus_tenant_idx").on(table.tenantId),
    /** Nome univoco per tenant tra i menù non archiviati. */
    uniqueNamePerTenant: uniqueIndex("menus_unique_name_per_tenant")
      .on(table.tenantId, table.name)
      .where(sql`${table.archivedAt} IS NULL`),
    /** Un solo menù attivo per tenant. */
    oneActivePerTenant: uniqueIndex("menus_one_active_per_tenant")
      .on(table.tenantId)
      .where(sql`${table.isActive} = 1 AND ${table.archivedAt} IS NULL`),
  })
);

export type Menu = typeof menus.$inferSelect;
export type NewMenu = typeof menus.$inferInsert;

/**
 * Voci del menù (migration 0052, Ondata 2C 2026-06-02).
 *
 * Ogni riga lega un `product` a un `menu` con `price_cents` override. Il composer
 * ordini usa SOLO menu_items per popolare il dropdown prodotti del menù attivo;
 * `products.default_price_cents` non è più fallback.
 *
 * UNIQUE(menu_id, product_id): un prodotto compare al massimo 1 volta per menù.
 * FK product RESTRICT: lo storico ordini non si rompe se cancello un prodotto.
 * FK menu CASCADE: archiviare/eliminare un menù non lascia voci orfane.
 */
export const menuItems = sqliteTable(
  "menu_items",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    menuId: text("menu_id").notNull().references(() => menus.id, { onDelete: "cascade" }),
    productId: text("product_id").notNull().references(() => products.id, { onDelete: "restrict" }),
    priceCents: integer("price_cents").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isVisible: integer("is_visible", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    tenantIdx: index("menu_items_tenant_idx").on(table.tenantId),
    menuIdx: index("menu_items_menu_idx").on(table.menuId),
    productIdx: index("menu_items_product_idx").on(table.productId),
    uniqueProductPerMenu: uniqueIndex("menu_items_unique_product_per_menu").on(table.menuId, table.productId),
    priceCheck: check("menu_items_price_cents_check", sql`${table.priceCents} >= 0`),
  })
);

export type MenuItem = typeof menuItems.$inferSelect;
export type NewMenuItem = typeof menuItems.$inferInsert;

/**
 * Categorie prodotto per tenant (migration 0046, 2026-05-17).
 * Sostituisce l'enum hard-coded `PRODUCT_CATEGORIES` (`src/lib/products/categories.ts`).
 * `products.category` resta `text`: la "FK" è soft (validazione service-side per non bloccare
 * archiviazione di una categoria che ha prodotti storici).
 */
export const productCategories = sqliteTable(
  "product_categories",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    tenantIdx: index("product_categories_tenant_idx").on(table.tenantId),
    tenantNameUdx: uniqueIndex("product_categories_tenant_name_uidx").on(table.tenantId, table.name),
    activeCheck: check("product_categories_active_check", sql`${table.active} IN (0, 1)`),
  })
);

export type ProductCategoryRow = typeof productCategories.$inferSelect;

/**
 * Litraggi/formati prodotto per tenant. Pattern analogo a productCategories.
 * Es. "0.7L", "1.5L", "750ml", "33cl", "shot 4cl".
 */
export const productVolumes = sqliteTable(
  "product_volumes",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    label: text("label").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    tenantIdx: index("product_volumes_tenant_idx").on(table.tenantId),
    tenantLabelUdx: uniqueIndex("product_volumes_tenant_label_uidx").on(table.tenantId, table.label),
    activeCheck: check("product_volumes_active_check", sql`${table.active} IN (0, 1)`),
  })
);

export type ProductVolume = typeof productVolumes.$inferSelect;

/**
 * Zone di magazzino per (tenant, location). L'owner crea le zone (es. "Cambusa",
 * "BarMusa", "BarMain") e decide quali sono abilitate alle vendite serata tramite
 * `active_for_orders`. Il cameriere, in creazione ordine, vede solo le zone con flag=1.
 */
export const warehouseZones = sqliteTable(
  "warehouse_zones",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    locationId: text("location_id").notNull().references(() => locations.id),
    name: text("name").notNull(),
    /** Flag globale: 1 = zona usabile dai camerieri per nuovi ordini, 0 = nascosta in UI ordine. */
    activeForOrders: integer("active_for_orders", { mode: "boolean" }).notNull().default(true),
    /**
     * Flag magazzino centrale: 1 = zona speciale buffer che accoglie le merci caricate dalle bolle,
     * prima di essere smistate alle zone fisiche. Una sola per tenant (partial UNIQUE index).
     * `activeForOrders` deve essere 0 lato service (i camerieri non vendono dal magazzino centrale).
     * Aggiunto 2026-05-17 (migration 0044).
     */
    isMainWarehouse: integer("is_main_warehouse", { mode: "boolean" }).notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    tenantLocationIdx: index("warehouse_zones_tenant_location_idx").on(table.tenantId, table.locationId),
    tenantLocationNameUdx: uniqueIndex("warehouse_zones_tenant_location_name_uidx").on(
      table.tenantId,
      table.locationId,
      table.name
    ),
    /** Una sola zona main_warehouse per tenant (partial UNIQUE su tenant_id WHERE flag=1). */
    mainWarehousePerTenantUdx: uniqueIndex("warehouse_zones_main_per_tenant_uidx")
      .on(table.tenantId)
      .where(sql`${table.isMainWarehouse} = 1`),
    activeForOrdersCheck: check(
      "warehouse_zones_active_for_orders_check",
      sql`${table.activeForOrders} IN (0, 1)`
    ),
  })
);

export type WarehouseZone = typeof warehouseZones.$inferSelect;

/**
 * Stock per (zona, prodotto) con modello doppio (committed/available):
 *   - `quantity`     = stock fisico reale in zona
 *   - `qtyReserved`  = quantità impegnata in ordini INVIATO/LETTO
 *   - disponibile per nuovo ordine = `quantity - qtyReserved`
 *
 * Semantica scalo (vincolante, in transazione atomica nei service Ordini):
 *   BOZZA→INVIATO: qtyReserved += N (con blocco hard se quantity-qtyReserved < N)
 *   INVIATO/LETTO→TERMINATO: quantity -= N AND qtyReserved -= N
 *   INVIATO/LETTO→ANNULLATO: qtyReserved -= N (le bottiglie non sono mai uscite)
 *
 * CHECK SQL: quantity ≥ 0, qtyReserved ≥ 0, qtyReserved ≤ quantity (no overselling).
 */
export const warehouseStock = sqliteTable(
  "warehouse_stock",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    zoneId: text("zone_id").notNull().references(() => warehouseZones.id, { onDelete: "cascade" }),
    productId: text("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull().default(0),
    qtyReserved: integer("qty_reserved").notNull().default(0),
    /** Valore di default applicato al primo INSERT del prodotto in questa zona (opzionale). */
    defaultQuantity: integer("default_quantity"),
    /**
     * Soglia di scorta minima (Step 18, migration 0050).
     * NULL = nessuna soglia configurata. N ≥ 0 = alert quando
     * available (quantity - qty_reserved) < low_threshold.
     */
    lowThreshold: integer("low_threshold"),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    zoneIdx: index("warehouse_stock_zone_idx").on(table.zoneId),
    zoneProductUdx: uniqueIndex("warehouse_stock_zone_product_uidx").on(table.zoneId, table.productId),
    thresholdIdx: index("warehouse_stock_threshold_idx")
      .on(table.tenantId, table.lowThreshold)
      .where(sql`${table.lowThreshold} IS NOT NULL`),
    quantityCheck: check("warehouse_stock_quantity_check", sql`${table.quantity} >= 0`),
    reservedCheck: check("warehouse_stock_qty_reserved_check", sql`${table.qtyReserved} >= 0`),
    reservedLeQuantityCheck: check(
      "warehouse_stock_reserved_le_quantity_check",
      sql`${table.qtyReserved} <= ${table.quantity}`
    ),
  })
);

export type WarehouseStock = typeof warehouseStock.$inferSelect;

/**
 * Storico movimenti stock — Step 17 (2026-06-01).
 * 4 tipi (LOAD/TRANSFER/ORDER_CONSUMED/ADJUSTMENT), quantity sempre positiva,
 * segno derivato da from_zone_id/to_zone_id. Vedi migration 0049 per i CHECK.
 */
export const stockMovements = sqliteTable(
  "stock_movements",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    type: text("type", { enum: ["LOAD", "TRANSFER", "ORDER_CONSUMED", "ADJUSTMENT"] }).notNull(),
    productId: text("product_id").notNull().references(() => products.id),
    fromZoneId: text("from_zone_id").references(() => warehouseZones.id),
    toZoneId: text("to_zone_id").references(() => warehouseZones.id),
    quantity: integer("quantity").notNull(),
    reason: text("reason", {
      enum: ["ROTTURA", "INVENTARIO", "OMAGGIO", "ERRORE_CARICO", "ALTRO"],
    }),
    note: text("note"),
    sourceType: text("source_type", { enum: ["stock_load", "event_order"] }),
    sourceId: text("source_id"),
    actorUserId: text("actor_user_id").notNull().references(() => users.id),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    tenantCreatedIdx: index("stock_movements_tenant_created_idx").on(
      table.tenantId,
      table.createdAt
    ),
    productIdx: index("stock_movements_product_idx").on(table.tenantId, table.productId),
    fromZoneIdx: index("stock_movements_from_zone_idx").on(table.tenantId, table.fromZoneId),
    toZoneIdx: index("stock_movements_to_zone_idx").on(table.tenantId, table.toZoneId),
    typeIdx: index("stock_movements_type_idx").on(table.tenantId, table.type),
    typeCheck: check(
      "stock_movements_type_check",
      sql`${table.type} IN ('LOAD','TRANSFER','ORDER_CONSUMED','ADJUSTMENT')`
    ),
    quantityCheck: check("stock_movements_quantity_check", sql`${table.quantity} >= 1`),
    zonePresenceCheck: check(
      "stock_movements_zone_presence_check",
      sql`${table.fromZoneId} IS NOT NULL OR ${table.toZoneId} IS NOT NULL`
    ),
    typeZoneInvariantCheck: check(
      "stock_movements_type_zone_invariant_check",
      sql`(${table.type} = 'LOAD' AND ${table.fromZoneId} IS NULL AND ${table.toZoneId} IS NOT NULL) OR (${table.type} = 'ORDER_CONSUMED' AND ${table.fromZoneId} IS NOT NULL AND ${table.toZoneId} IS NULL) OR (${table.type} = 'TRANSFER' AND ${table.fromZoneId} IS NOT NULL AND ${table.toZoneId} IS NOT NULL AND ${table.fromZoneId} <> ${table.toZoneId}) OR (${table.type} = 'ADJUSTMENT' AND ((${table.fromZoneId} IS NOT NULL AND ${table.toZoneId} IS NULL) OR (${table.fromZoneId} IS NULL AND ${table.toZoneId} IS NOT NULL)))`
    ),
    reasonCheck: check(
      "stock_movements_reason_check",
      sql`${table.reason} IS NULL OR ${table.reason} IN ('ROTTURA','INVENTARIO','OMAGGIO','ERRORE_CARICO','ALTRO')`
    ),
  })
);

export type StockMovement = typeof stockMovements.$inferSelect;
export type StockMovementType = StockMovement["type"];
export type StockMovementReason = NonNullable<StockMovement["reason"]>;

/**
 * Carichi di magazzino (bolle) — sub-step 4 del modulo Magazzino (2026-05-17).
 * Ogni carico rappresenta l'ingresso di merce nel magazzino centrale. NON eliminabile
 * in MVP (storia di magazzino). Totali denormalizzati (`total_items`, `total_quantity`)
 * per evitare aggregazioni in liste.
 */
export const stockLoads = sqliteTable(
  "stock_loads",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    createdByUserId: text("created_by_user_id").notNull().references(() => users.id),
    /** Nome fornitore (testo libero, opzionale). */
    supplierName: text("supplier_name"),
    /** Numero documento bolla / DDT (testo libero, opzionale). */
    documentRef: text("document_ref"),
    notes: text("notes"),
    /** Conteggio righe del carico, denormalizzato all'INSERT. */
    totalItems: integer("total_items").notNull().default(0),
    /** Somma `quantity` di tutte le righe del carico, denormalizzato all'INSERT. */
    totalQuantity: integer("total_quantity").notNull().default(0),
    /** TS-2.2: riga di ai_requests dell'estrazione OCR che ha pre-compilato il carico (audit G-08). */
    aiRequestId: text("ai_request_id").references(() => aiRequests.id),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    tenantIdx: index("stock_loads_tenant_id_idx").on(table.tenantId),
    tenantDateIdx: index("stock_loads_tenant_date_idx").on(table.tenantId, table.createdAt),
  })
);

export type StockLoad = typeof stockLoads.$inferSelect;

/**
 * Righe di un carico. `product_name_snapshot` permette di mostrare il nome originale
 * anche dopo che il prodotto viene rinominato in catalogo.
 *
 * FK: load_id ON DELETE CASCADE (la riga senza carico non ha senso, anche se in MVP
 * non eliminiamo carichi). product_id ON DELETE RESTRICT (storico magazzino protetto).
 */
export const stockLoadItems = sqliteTable(
  "stock_load_items",
  {
    id: text("id").primaryKey(),
    loadId: text("load_id").notNull().references(() => stockLoads.id, { onDelete: "cascade" }),
    productId: text("product_id").notNull().references(() => products.id, { onDelete: "restrict" }),
    productNameSnapshot: text("product_name_snapshot").notNull(),
    /** PEZZI SINGOLI caricati (es. 10 CT × 24 = 240). Fonte per scalo stock. */
    quantity: integer("quantity").notNull(),
    /** U.M. della bolla (BT/CT/PZ/…), migration 0057. Null per carichi pre-0057. */
    unitReceived: text("unit_received"),
    /** Quantità in unità-bolla (es. 10 cartoni), prima del × pack. */
    quantityUnits: integer("quantity_units"),
    /** Pezzi per cartone applicati al carico (snapshot). Null = singolo (×1). */
    packSize: integer("pack_size"),
    /** Prezzo unitario di acquisto in centesimi (per unità U.M.), opzionale. */
    unitPriceCents: integer("unit_price_cents"),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    loadIdx: index("stock_load_items_load_idx").on(table.loadId),
    productIdx: index("stock_load_items_product_idx").on(table.productId),
    quantityCheck: check("stock_load_items_quantity_check", sql`${table.quantity} >= 1`),
  })
);

export type StockLoadItem = typeof stockLoadItems.$inferSelect;

// --- Magazzino intelligente (TS-2.4): standard per zona, distinte di prelievo ---

/**
 * Quantità standard di un prodotto per una zona bar (TS-2.4 punto 1).
 * La distinta di prelievo si genera come standard − giacenza zona, arrotondato
 * al pack. La cambusa resta esclusa dal rifornimento automatico (vedi
 * pick-lists.service.ts). Soft delete: unique parziale su zona+prodotto.
 */
export const zoneProductStandards = sqliteTable(
  "zone_product_standards",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    zoneId: text("zone_id")
      .notNull()
      .references(() => warehouseZones.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    /** Pezzi che la zona deve avere a inizio serata (0 = standard azzerato). */
    standardQty: integer("standard_qty").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by").references(() => users.id),
    updatedBy: text("updated_by").references(() => users.id),
    deletedAt: text("deleted_at"),
  },
  (table) => ({
    zoneProductUdx: uniqueIndex("zone_product_standards_zone_product_uidx")
      .on(table.zoneId, table.productId)
      .where(sql`${table.deletedAt} IS NULL`),
    tenantZoneIdx: index("zone_product_standards_tenant_zone_idx").on(
      table.tenantId,
      table.zoneId
    ),
    tenantProductIdx: index("zone_product_standards_tenant_product_idx").on(
      table.tenantId,
      table.productId
    ),
    qtyCheck: check("zone_product_standards_qty_check", sql`${table.standardQty} >= 0`),
  })
);

export type ZoneProductStandard = typeof zoneProductStandards.$inferSelect;

/**
 * Distinta di prelievo magazzino centrale → zona (TS-2.4 punto 2).
 * Generata dopo un carico o un inventario dai delta rispetto agli standard;
 * il magazziniere spunta ogni riga e SOLO alla spunta si registra il
 * trasferimento (le giacenze riflettono la realtà fisica, mai il piano).
 */
export const pickLists = sqliteTable(
  "pick_lists",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** Zona di destinazione del rifornimento. */
    zoneId: text("zone_id")
      .notNull()
      .references(() => warehouseZones.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["open", "completed", "cancelled"] })
      .notNull()
      .default("open"),
    /** Cosa ha originato la distinta (carico bolla, inventario, generazione manuale). */
    origin: text("origin", { enum: ["load", "inventory", "manual"] })
      .notNull()
      .default("manual"),
    completedAt: text("completed_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by").references(() => users.id),
    updatedBy: text("updated_by").references(() => users.id),
    deletedAt: text("deleted_at"),
  },
  (table) => ({
    tenantCreatedIdx: index("pick_lists_tenant_created_idx").on(table.tenantId, table.createdAt),
    tenantZoneIdx: index("pick_lists_tenant_zone_idx").on(table.tenantId, table.zoneId),
    tenantStatusIdx: index("pick_lists_tenant_status_idx").on(table.tenantId, table.status),
    statusCheck: check(
      "pick_lists_status_check",
      sql`${table.status} IN ('open','completed','cancelled')`
    ),
    originCheck: check(
      "pick_lists_origin_check",
      sql`${table.origin} IN ('load','inventory','manual')`
    ),
  })
);

export type PickList = typeof pickLists.$inferSelect;

/**
 * Riga di distinta: un prodotto da portare alla zona. La spunta (status done)
 * registra il TRANSFER centrale→zona nella stessa transazione e salva
 * movement_id: la doppia spunta è idempotente (riga già done = no-op).
 */
export const pickListItems = sqliteTable(
  "pick_list_items",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    pickListId: text("pick_list_id")
      .notNull()
      .references(() => pickLists.id, { onDelete: "cascade" }),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    /** Pezzi da portare (delta standard − giacenza, arrotondato al pack). */
    requestedQty: integer("requested_qty").notNull(),
    status: text("status", { enum: ["pending", "done", "skipped"] })
      .notNull()
      .default("pending"),
    /** Pezzi effettivamente trasferiti alla spunta (può differire dal richiesto). */
    transferredQty: integer("transferred_qty"),
    /** Movimento TRANSFER registrato alla spunta (audit + idempotenza). */
    movementId: text("movement_id").references(() => stockMovements.id),
    doneAt: text("done_at"),
    doneBy: text("done_by").references(() => users.id),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by").references(() => users.id),
    updatedBy: text("updated_by").references(() => users.id),
    deletedAt: text("deleted_at"),
  },
  (table) => ({
    listProductUdx: uniqueIndex("pick_list_items_list_product_uidx")
      .on(table.pickListId, table.productId)
      .where(sql`${table.deletedAt} IS NULL`),
    tenantListIdx: index("pick_list_items_tenant_list_idx").on(table.tenantId, table.pickListId),
    tenantStatusIdx: index("pick_list_items_tenant_status_idx").on(table.tenantId, table.status),
    requestedQtyCheck: check("pick_list_items_requested_qty_check", sql`${table.requestedQty} >= 1`),
    statusCheck: check(
      "pick_list_items_status_check",
      sql`${table.status} IN ('pending','done','skipped')`
    ),
  })
);

export type PickListItem = typeof pickListItems.$inferSelect;

// --- Ordini serata: ciclo di vita completo (Step 15, 2026-05-17) ---

/**
 * Ordini serata: vista unica per evento; `source_ui` impostato dal server (percorso API),
 * mai dall'utente.
 *
 * Ciclo di vita stato (vincolante): BOZZA → INVIATO → LETTO → TERMINATO, + ANNULLATO
 * da qualunque stato pre-TERMINATO. Vedi `cambusa-spec.md` → Amendment 2026-05-17.
 *
 * Concorrenza: optimistic via `version`. Ogni mutazione (sull'ordine o sulle sue righe)
 * incrementa `version` in transazione; UPDATE WHERE version=? → 0 righe = 409 Conflict.
 *
 * Erogazione: l'intero ordine eroga da `zone_id` (warehouse_zones), scelto in BOZZA
 * e immutabile lato service dopo creazione.
 */
export const eventOrders = sqliteTable(
  "event_orders",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    eventId: text("event_id").notNull().references(() => events.id),
    /**
     * Prenotazione di riferimento. NULLABLE da migration 0047: gli ordini "WALKIN"
     * (volatili, senza tavolo) non hanno una reservation. Il CHECK constraint DB
     * garantisce l'invariante: TABLE↔reservation_id NOT NULL, WALKIN↔reservation_id NULL.
     */
    reservationId: text("reservation_id").references(() => tableReservations.id),
    /**
     * Tipo ordine (introdotto migration 0047):
     *   - "TABLE": ordine collegato a una prenotazione (cliente al tavolo);
     *   - "WALKIN": ordine volatile senza tavolo (bancone, offerto dalla casa, staff).
     * Vincolo CHECK invariante con reservationId — vedi commento sopra.
     */
    orderType: text("order_type", { enum: ["TABLE", "WALKIN"] })
      .notNull()
      .default("TABLE"),
    /** Utente autenticato che ha creato l’ordine (attore creatore). Indipendente da `source_ui`. */
    createdByUserId: text("created_by_user_id").notNull().references(() => users.id),
    /** Contesto applicativo da cui è nato l’ordine (origine UI). Non sostituisce `created_by_user_id`. */
    sourceUi: text("source_ui", {
      enum: ["CAMBUSA_ORDINI_SERATA", "SERATA_PRENOTAZIONE"],
    }).notNull(),
    status: text("status", {
      enum: ["BOZZA", "INVIATO", "LETTO", "TERMINATO", "ANNULLATO"],
    })
      .notNull()
      .default("BOZZA"),
    /** Zona di magazzino da cui l'ordine eroga; nullable solo per righe legacy pre-0043. */
    zoneId: text("zone_id").references(() => warehouseZones.id),
    /** Optimistic concurrency: WHERE id=? AND version=? → SET version=version+1. */
    version: integer("version").notNull().default(1),
    /** Totale ordine in centesimi; denormalizzato, ricalcolato in transazione a ogni mutazione riga. */
    totalCents: integer("total_cents").notNull().default(0),
    /**
     * Over-budget (migration 0064): true se all'invio il totale ordine ha superato il
     * budget del tavolo (somma prezzi paganti della prenotazione). Tetto MORBIDO: l'invio
     * è consentito con conferma esplicita di owner/manager; il flag segnala che la
     * differenza va saldata in cassa (badge in lista Ordini Serata). Sempre false per WALKIN
     * e per tavoli senza budget (prezzi paganti non impostati).
     */
    overBudget: integer("over_budget", { mode: "boolean" }).notNull().default(false),
    /** Differenza (centesimi) totale ordine − budget tavolo, snapshot all'invio. 0 se non over-budget. */
    overBudgetCents: integer("over_budget_cents").notNull().default(0),
    /** Audit transizioni di stato: timestamp ISO dell'ultima transizione. */
    statusChangedAt: text("status_changed_at"),
    /** Audit transizioni di stato: utente che ha eseguito l'ultima transizione. */
    statusChangedByUserId: text("status_changed_by_user_id").references(() => users.id),
    /** Motivo annullamento (obbligatorio a livello service quando status=ANNULLATO). */
    cancelledReason: text("cancelled_reason"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    eventIdIdx: index("event_orders_event_id_idx").on(table.eventId),
    reservationIdIdx: index("event_orders_reservation_id_idx").on(table.reservationId),
    /** Index su (eventId, orderType) per query "tutti i walk-in di questa serata". */
    orderTypeIdx: index("event_orders_order_type_idx").on(table.eventId, table.orderType),
    orderTypeCheck: check("event_orders_order_type_check", sql`${table.orderType} IN ('TABLE', 'WALKIN')`),
    /** Invariante TABLE↔reservation: TABLE ha sempre la prenotazione, WALKIN mai. */
    reservationInvariantCheck: check(
      "event_orders_reservation_invariant_check",
      sql`(${table.orderType} = 'TABLE' AND ${table.reservationId} IS NOT NULL) OR (${table.orderType} = 'WALKIN' AND ${table.reservationId} IS NULL)`
    ),
  })
);

export type EventOrder = typeof eventOrders.$inferSelect;

/**
 * Righe ordine. Snapshot di nome e prezzo congelati **all'aggiunta della riga**, non
 * all'invio dell'ordine: se l'owner cambia il prezzo prodotto a serata in corso, le
 * righe già in bozza non si ricalcolano (decisione 2026-05-17).
 *
 * Niente status per riga (lo stato è dell'ordine). Niente cancelled_at: in BOZZA si
 * cancella e basta; post-INVIATO l'ordine è immutabile e ulteriori aggiunte generano
 * un nuovo ordine sulla stessa prenotazione.
 *
 * FK: order_id ON DELETE CASCADE (riga senza ordine non ha vita).
 *     product_id ON DELETE RESTRICT (storico ordini protetto; usare soft archive).
 */
export const eventOrderItems = sqliteTable(
  "event_order_items",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id").notNull().references(() => eventOrders.id, { onDelete: "cascade" }),
    productId: text("product_id").notNull().references(() => products.id, { onDelete: "restrict" }),
    nameSnapshot: text("name_snapshot").notNull(),
    unitPriceCentsSnapshot: integer("unit_price_cents_snapshot").notNull(),
    quantity: integer("quantity").notNull(),
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    orderIdx: index("event_order_items_order_id_idx").on(table.orderId),
    productIdx: index("event_order_items_product_id_idx").on(table.productId),
    quantityCheck: check("event_order_items_quantity_check", sql`${table.quantity} >= 1`),
    priceCheck: check(
      "event_order_items_unit_price_check",
      sql`${table.unitPriceCentsSnapshot} >= 0`
    ),
  })
);

export type EventOrderItem = typeof eventOrderItems.$inferSelect;

// --- Requests-only mode: table requests (no venue linkage, demand only) ---
//
// DEPRECATED / DEAD as of 2026-06-13. The old "table_requests" demand-collection
// flow for no-floorplan venues was superseded by list-mode reservations: a
// no-floorplan venue now creates venue_tables in the /tavoli catalog and books
// them via /serate/[eventId] (EventTavoliSection in list mode). The client
// component, service, repo and API routes that used this table were removed.
// The DB table + these definitions are intentionally KEPT in place (no DROP
// migration) — see the cleanup decision: leave the table, remove only the
// unreachable TS code. Do NOT wire new code to this table; use reservations.
export const tableRequests = sqliteTable(
  "table_requests",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    eventId: text("event_id").notNull().references(() => events.id),
    /** User who created the request (PR = self; owner/manager = creator). Used for PR-scoped visibility. */
    createdByUserId: text("created_by_user_id").references(() => users.id),
    guestName: text("guest_name"),
    peopleCount: integer("people_count").notNull().default(0),
    requestedZone: text("requested_zone"),
    prName: text("pr_name"),
    expectedArrival: text("expected_arrival"),
    status: text("status", {
      enum: ["PENDING", "CONFIRMED", "ARRIVED", "CANCELLED", "NO_SHOW"],
    }).notNull().default("PENDING"),
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    eventIdIdx: index("table_requests_event_id_idx").on(table.eventId),
  })
);

// --- Event operational: live table state per (event, venue_table) — single source for map ---

export const eventTableLive = sqliteTable(
  "event_table_live",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull().references(() => tenants.id),
    eventId: text("event_id").notNull().references(() => events.id),
    venueTableId: text("venue_table_id").notNull().references(() => venueTables.id),
    liveStatus: text("live_status", {
      enum: ["FREE", "RESERVED", "ACTIVE"],
    }).notNull().default("FREE"),
    peopleCount: integer("people_count").notNull().default(0),
    payersCount: integer("payers_count").notNull().default(0),
    paymentSummary: text("payment_summary"),
    prName: text("pr_name"),
    notes: text("notes"),
    /** Nome prenotazione / ospite (unica fonte operativa in serata; tabella, mappa, pannello). */
    guestName: text("guest_name"),
    /**
     * Posizione runtime tavolo sede prenotato sulla mappa serata (coordinate canvas piantina).
     * Non modifica `floorplan_objects`; null finché non posizionato / dopo clear hold.
     */
    mapCanvasX: integer("map_canvas_x"),
    mapCanvasY: integer("map_canvas_y"),
    mapCanvasW: integer("map_canvas_w"),
    mapCanvasH: integer("map_canvas_h"),
    mapCanvasRotation: integer("map_canvas_rotation").default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => ({
    eventVenueUnique: uniqueIndex("event_table_live_event_venue_uidx").on(table.eventId, table.venueTableId),
  })
);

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

// --- Platform admin (/app/admin/* access) ---

export const platformAdmins = sqliteTable("platform_admins", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id),
  createdAt: text("created_at").notNull(),
});

// --- Floorplan requests (club requests, admin reviews/assigns) ---

export const floorplanRequests = sqliteTable("floorplan_requests", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  requestedByUserId: text("requested_by_user_id")
    .notNull()
    .references(() => users.id),
  locationId: text("location_id").references(() => locations.id),
  noteFromUser: text("note_from_user"),
  status: text("status", {
    enum: ["PENDING", "APPROVED", "REJECTED"],
  }).notNull(),
  reviewedAt: text("reviewed_at"),
  reviewedByUserId: text("reviewed_by_user_id").references(() => users.id),
  noteFromAdmin: text("note_from_admin"),
  assignedTemplateId: text("assigned_template_id").references(() => floorplanTemplates.id),
  createdFloorplanId: text("created_floorplan_id").references(() => floorplans.id),
  createdAt: text("created_at").notNull(),
});

// --- Invites (email-nominative, tokenHash, maxUses=1) ---

export const invites = sqliteTable("invites", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  email: text("email").notNull(),
  role: text("role", {
    enum: ["owner", "admin", "manager", "staff", "cambusa", "cassa", "pr", "customer"],
  }).notNull(),
  // SC3: scope carried by the invite so a LIMITED membership can be created end-to-end.
  // acceptInvite copies these onto the new membership row.
  scopeType: text("scope_type", { enum: ["ALL", "LIMITED"] }).notNull().default("ALL"),
  scopeLocationIdsJson: text("scope_location_ids_json"),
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
  // "Ricordami" propagato dal login allo step 2FA (il login non emette ancora il
  // cookie quando 2FA è attiva). Letto in verify2fa per scegliere la durata cookie.
  rememberMe: integer("remember_me", { mode: "boolean" }).notNull().default(false),
  // Metodo di autenticazione iniziale ('password' | 'oauth_google' | ...), così
  // verify2fa registra in login_history il metodo reale anche sul flusso OAuth+2FA.
  method: text("method"),
});

// --- OAuth (Google / Apple / Microsoft) ---

/**
 * Account OAuth collegato a un utente. Un utente può avere più provider linkati.
 * Per utenti registrati solo via OAuth, users.password_hash contiene un placeholder
 * non utilizzabile per login (vedi auth.service.ts → OAUTH_ONLY_PASSWORD_HASH).
 */
export const oauthAccounts = sqliteTable(
  "oauth_accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    provider: text("provider", { enum: ["google", "apple", "microsoft"] }).notNull(),
    /** "sub" claim dal provider — identificatore stabile dell'account presso quel provider. */
    providerAccountId: text("provider_account_id").notNull(),
    /** Email associata all'account presso il provider (può differire da users.email). */
    email: text("email"),
    createdAt: integer("created_at").notNull(),
    lastUsedAt: integer("last_used_at"),
  },
  (table) => ({
    providerSubUdx: uniqueIndex("oauth_accounts_provider_sub_uidx").on(
      table.provider,
      table.providerAccountId
    ),
    userIdIdx: index("oauth_accounts_user_id_idx").on(table.userId),
  })
);

/**
 * State CSRF + PKCE code_verifier per il flusso OAuth.
 * Riga monouso, durata breve (10 minuti). Consumata in /callback dopo verifica.
 */
export const oauthStates = sqliteTable("oauth_states", {
  state: text("state").primaryKey(),
  provider: text("provider", { enum: ["google", "apple", "microsoft"] }).notNull(),
  codeVerifier: text("code_verifier").notNull(),
  /** Pagina di destinazione post-login (default: /app). */
  redirectTo: text("redirect_to"),
  /** "register" o "login" — usato solo per analytics/log, non cambia la logica. */
  intent: text("intent", { enum: ["login", "register"] }).notNull(),
  /** "Ricordami" selezionato in /start: propagato al callback per la durata cookie. */
  rememberMe: integer("remember_me", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

// --- Password reset ---

export const passwordResetTokens = sqliteTable(
  "password_reset_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: integer("expires_at").notNull(),
    usedAt: integer("used_at"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => ({
    userIdIdx: index("password_reset_tokens_user_id_idx").on(table.userId),
  })
);

// --- Email change requests ---

/**
 * Cambio email: l'utente conferma cliccando il link inviato al NUOVO indirizzo.
 * Una volta confermato, users.email viene aggiornato. Token monouso 1h.
 */
export const emailChangeRequests = sqliteTable(
  "email_change_requests",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    newEmail: text("new_email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: integer("expires_at").notNull(),
    usedAt: integer("used_at"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => ({
    userIdIdx: index("email_change_requests_user_id_idx").on(table.userId),
  })
);

// --- Recovery codes 2FA ---

/**
 * Codici di backup monouso per 2FA. Generati a batch di 10 quando l'utente
 * abilita 2FA o clicca "Rigenera codici". Salvati come hash; mostrati in chiaro
 * solo una volta al momento della generazione.
 */
export const recoveryCodes = sqliteTable(
  "recovery_codes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    codeHash: text("code_hash").notNull(),
    usedAt: integer("used_at"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => ({
    userIdIdx: index("recovery_codes_user_id_idx").on(table.userId),
    codeHashIdx: index("recovery_codes_code_hash_idx").on(table.codeHash),
  })
);

// --- Login history ---

/**
 * Storico accessi (anche fallimentari). Mostrato nell'area Sicurezza dell'utente.
 * Method: 'password' | 'oauth_google' | 'oauth_apple' | 'oauth_microsoft' | 'recovery_code'.
 */
export const loginHistory = sqliteTable(
  "login_history",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    loggedInAt: integer("logged_in_at").notNull(),
    method: text("method").notNull(),
    success: integer("success", { mode: "boolean" }).notNull().default(true),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
  },
  (table) => ({
    userIdLoggedAtIdx: index("login_history_user_id_logged_at_idx").on(
      table.userId,
      table.loggedInAt
    ),
  })
);

// --- Audit log ---

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").references(() => tenants.id),
    actorUserId: text("actor_user_id").references(() => users.id),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    metaJson: text("meta_json"),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    /** Viewer audit (migration 0054): lista per tenant ordinata per data. */
    tenantCreatedIdx: index("audit_log_tenant_created_idx").on(table.tenantId, table.createdAt),
  })
);

/**
 * Preferenze notifiche per utente (migration 0055). prefs_json = matrice
 * categoria × canale {email, push}; merge coi default lato codice.
 */
export const userNotificationPrefs = sqliteTable("user_notification_prefs", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  prefsJson: text("prefs_json").notNull(),
  updatedAt: text("updated_at").notNull(),
});

// --- In-app notifications ---

export const notifications = sqliteTable("notifications", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body"),
  metaJson: text("meta_json"),
  readAt: text("read_at"),
  createdAt: text("created_at").notNull(),
});

// --- Web Push subscriptions (migration 0060) ---

/**
 * Sottoscrizioni Web Push per utente/browser (N2). `endpoint` UNIQUE: la stessa
 * installazione che ri-sottoscrive aggiorna le chiavi invece di duplicare la riga.
 */
export const pushSubscriptions = sqliteTable("push_subscriptions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: text("created_at").notNull(),
});

// --- Devices (kiosk / operatori PIN) ---

/**
 * Dispositivo del locale (tablet/palmare) abbinato a un tenant (migration 0059).
 * Flusso POS: l'owner crea il device → pairing code monouso (hash + TTL); il tablet
 * lo invia a /api/devices/pair → riceve un cookie device a lunga durata (tokenHash).
 * Gli operatori sbloccano poi il turno con un PIN. Revoca = revokedAt: invalida le
 * sessioni operatore emesse su quel device (enforcement node-side).
 */
export const devices = sqliteTable("devices", {
  id: text("id").primaryKey(),
  tenantId: text("tenant_id").notNull().references(() => tenants.id),
  name: text("name").notNull(),
  /** Hash del device token (cookie tavo_device). Null finché non abbinato. */
  tokenHash: text("token_hash").unique(),
  /** Hash del pairing code monouso; null dopo l'abbinamento. */
  pairingCodeHash: text("pairing_code_hash"),
  pairingExpiresAt: integer("pairing_expires_at"),
  pairedAt: integer("paired_at"),
  lastSeenAt: integer("last_seen_at"),
  createdByUserId: text("created_by_user_id").notNull().references(() => users.id),
  createdAt: integer("created_at").notNull(),
  revokedAt: integer("revoked_at"),
});

// --- Idempotency (H1–H3) ---

/**
 * Dedup di POST non idempotenti (creazione ordini walk-in, check-in PR, transizione
 * stato evento). Il client invia l'header `Idempotency-Key`; la prima richiesta esegue
 * e memorizza status + body, i replay con la stessa chiave ricevono la risposta in cache.
 * - Scope = (tenant, route) → chiavi uguali su route diverse non collidono.
 * - requestHash rileva il riuso della stessa chiave con payload diverso (→ 422).
 * - Solo le risposte 2xx vengono "completate"; gli errori liberano la chiave per il retry.
 * Vedi src/lib/idempotency.ts.
 */
export const idempotencyKeys = sqliteTable(
  "idempotency_keys",
  {
    id: text("id").primaryKey(),
    /** "" quando la route non è tenant-scoped (l'indice unique tratta NULL come distinti). */
    tenantId: text("tenant_id").notNull().default(""),
    /** Identificatore logico della route, es. "event-orders.walkin". */
    scope: text("scope").notNull(),
    /** Valore dell'header Idempotency-Key inviato dal client. */
    idemKey: text("idem_key").notNull(),
    userId: text("user_id"),
    /** sha256 del body normalizzato; null se non calcolabile. */
    requestHash: text("request_hash"),
    statusCode: integer("status_code"),
    responseBody: text("response_body"),
    state: text("state", { enum: ["in_progress", "completed"] }).notNull(),
    createdAt: integer("created_at").notNull(),
    completedAt: integer("completed_at"),
  },
  (table) => ({
    scopeKeyUnique: uniqueIndex("idempotency_keys_scope_key_unique").on(
      table.tenantId,
      table.scope,
      table.idemKey
    ),
  })
);

export type IdempotencyKeyRow = typeof idempotencyKeys.$inferSelect;

// Types for use in services
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Tenant = typeof tenants.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;
export type Location = typeof locations.$inferSelect;
export type NewLocation = typeof locations.$inferInsert;
export type LocationZone = typeof locationZones.$inferSelect;
export type NewLocationZone = typeof locationZones.$inferInsert;
export type GlobalFloorplanLayout = typeof globalFloorplanLayouts.$inferSelect;
export type NewGlobalFloorplanLayout = typeof globalFloorplanLayouts.$inferInsert;
export type FloorplanAssignment = typeof floorplanAssignments.$inferSelect;
export type NewFloorplanAssignment = typeof floorplanAssignments.$inferInsert;
export type Floorplan = typeof floorplans.$inferSelect;
export type NewFloorplan = typeof floorplans.$inferInsert;
export type FloorplanTemplate = typeof floorplanTemplates.$inferSelect;
export type NewFloorplanTemplate = typeof floorplanTemplates.$inferInsert;
export type FloorplanRequest = typeof floorplanRequests.$inferSelect;
export type NewFloorplanRequest = typeof floorplanRequests.$inferInsert;
export type FloorplanObject = typeof floorplanObjects.$inferSelect;
export type NewFloorplanObject = typeof floorplanObjects.$inferInsert;
export type VenueTable = typeof venueTables.$inferSelect;
export type NewVenueTable = typeof venueTables.$inferInsert;
export type Membership = typeof memberships.$inferSelect;
export type NewMembership = typeof memberships.$inferInsert;
export type PublicClubProfile = typeof publicClubProfiles.$inferSelect;
export type Format = typeof formats.$inferSelect;
export type Event = typeof events.$inferSelect;
export type PrList = typeof prLists.$inferSelect;
export type PrListEntry = typeof prListEntries.$inferSelect;
export type TableReservation = typeof tableReservations.$inferSelect;
export type NewTableReservation = typeof tableReservations.$inferInsert;
export type TableRequest = typeof tableRequests.$inferSelect;
export type NewTableRequest = typeof tableRequests.$inferInsert;
export type EventTableLive = typeof eventTableLive.$inferSelect;
export type NewEventTableLive = typeof eventTableLive.$inferInsert;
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
export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;
export type OAuthAccount = typeof oauthAccounts.$inferSelect;
export type NewOAuthAccount = typeof oauthAccounts.$inferInsert;
export type OAuthState = typeof oauthStates.$inferSelect;
export type NewOAuthState = typeof oauthStates.$inferInsert;
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type NewPasswordResetToken = typeof passwordResetTokens.$inferInsert;
export type EmailChangeRequest = typeof emailChangeRequests.$inferSelect;
export type NewEmailChangeRequest = typeof emailChangeRequests.$inferInsert;
export type RecoveryCode = typeof recoveryCodes.$inferSelect;
export type NewRecoveryCode = typeof recoveryCodes.$inferInsert;
export type LoginHistoryEntry = typeof loginHistory.$inferSelect;
export type NewLoginHistoryEntry = typeof loginHistory.$inferInsert;
export type Device = typeof devices.$inferSelect;
export type NewDevice = typeof devices.$inferInsert;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type NewPushSubscription = typeof pushSubscriptions.$inferInsert;

// --- Analytics: viste salvate (migration 0063; allineata a schema.ts in TS-0.2) ---

/**
 * Viste salvate della pagina Analytics (H.8): preset per serata singola
 * (`serata_id`) oppure per intervallo date (`range_from`/`range_to`).
 * Usata via SQL raw da `src/services/analytics-saved-views.service.ts`.
 */
export const analyticsSavedViews = sqliteTable(
  "analytics_saved_views",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    serataId: text("serata_id"),
    rangeFrom: text("range_from"),
    rangeTo: text("range_to"),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    tenantUserIdx: index("analytics_saved_views_tenant_user_idx").on(table.tenantId, table.userId),
  })
);

export type AnalyticsSavedView = typeof analyticsSavedViews.$inferSelect;
export type NewAnalyticsSavedView = typeof analyticsSavedViews.$inferInsert;

// --- Entitlement: piani, moduli e feature per tenant (TS-1.1, migration 0001) ---
//
// Regola commerciale e tecnica: modulo non venduto = modulo inaccessibile.
// `plans`/`plan_modules`/`plan_features` sono dati di piattaforma (nessun
// tenant_id); `tenant_modules` e `tenant_feature_overrides` sono dati di tenant
// con tenant_id come prima colonna degli indici (G-09/P-01). Tutte nascono con
// i campi standard; created_by/updated_by si valorizzeranno dal contesto della
// richiesta (AsyncLocalStorage, TS-1.2) — fino ad allora restano null.
// `source` vale sempre 'manual' finché non esiste il billing (TS-5.5).

export const plans = sqliteTable(
  "plans",
  {
    id: text("id").primaryKey(),
    /** Codice logico referenziato da tenants.plan (es. "pilot"). */
    code: text("code").notNull(),
    name: text("name").notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by").references(() => users.id),
    updatedBy: text("updated_by").references(() => users.id),
    deletedAt: text("deleted_at"),
  },
  (table) => ({
    codeUdx: uniqueIndex("plans_code_udx").on(table.code),
  })
);

export const planModules = sqliteTable(
  "plan_modules",
  {
    id: text("id").primaryKey(),
    planId: text("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    /** Chiave modulo dal registro tipizzato (core, club, restaurant, hotel). */
    moduleKey: text("module_key").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by").references(() => users.id),
    updatedBy: text("updated_by").references(() => users.id),
    deletedAt: text("deleted_at"),
  },
  (table) => ({
    planModuleUdx: uniqueIndex("plan_modules_plan_module_udx").on(table.planId, table.moduleKey),
  })
);

export const planFeatures = sqliteTable(
  "plan_features",
  {
    id: text("id").primaryKey(),
    planId: text("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    /** Chiave feature o limite dal registro (club.floorplan, users.max, …). */
    featureKey: text("feature_key").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    /** Valore del limite per le chiavi LIMITS; null = illimitato. */
    limitValue: integer("limit_value"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by").references(() => users.id),
    updatedBy: text("updated_by").references(() => users.id),
    deletedAt: text("deleted_at"),
  },
  (table) => ({
    planFeatureUdx: uniqueIndex("plan_features_plan_feature_udx").on(table.planId, table.featureKey),
  })
);

export const tenantModules = sqliteTable(
  "tenant_modules",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    moduleKey: text("module_key").notNull(),
    status: text("status", { enum: ["active", "trial", "suspended", "disabled"] })
      .notNull()
      .default("active"),
    activatedAt: text("activated_at"),
    expiresAt: text("expires_at"),
    /** Origine dell'attivazione: 'manual' fino al billing (TS-5.5). */
    source: text("source").notNull().default("manual"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by").references(() => users.id),
    updatedBy: text("updated_by").references(() => users.id),
    deletedAt: text("deleted_at"),
  },
  (table) => ({
    tenantModuleUdx: uniqueIndex("tenant_modules_tenant_module_udx").on(
      table.tenantId,
      table.moduleKey
    ),
    tenantIdx: index("tenant_modules_tenant_idx").on(table.tenantId),
  })
);

export const tenantFeatureOverrides = sqliteTable(
  "tenant_feature_overrides",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    featureKey: text("feature_key").notNull(),
    /** Override del flag; null = non tocca enabled del piano. */
    enabled: integer("enabled", { mode: "boolean" }),
    /** Override del limite; null = non tocca il limite del piano. */
    limitValue: integer("limit_value"),
    reason: text("reason"),
    expiresAt: text("expires_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by").references(() => users.id),
    updatedBy: text("updated_by").references(() => users.id),
    deletedAt: text("deleted_at"),
  },
  (table) => ({
    tenantFeatureUdx: uniqueIndex("tenant_feature_overrides_tenant_feature_udx").on(
      table.tenantId,
      table.featureKey
    ),
    tenantIdx: index("tenant_feature_overrides_tenant_idx").on(table.tenantId),
  })
);

export type Plan = typeof plans.$inferSelect;
export type PlanModule = typeof planModules.$inferSelect;
export type PlanFeature = typeof planFeatures.$inferSelect;
export type TenantModule = typeof tenantModules.$inferSelect;
export type TenantFeatureOverride = typeof tenantFeatureOverrides.$inferSelect;

/* ============================================================
 * AI Gateway (TS-2.1, G-06..G-08).
 * ============================================================ */

/**
 * Log di ogni chiamata AI (ledger append-only come audit_log: niente
 * updated_* né deleted_at). L'input non si salva MAI in chiaro: solo hash sha256
 * e dimensione. L'output si salva solo per sensibilità `public`; altrimenti
 * solo il suo hash.
 */
export const aiRequests = sqliteTable(
  "ai_requests",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id),
    /** Modulo chiamante dal registro (core, club, …). */
    module: text("module").notNull(),
    /** Task registrato, es. `inventory.ddt_extract`. */
    task: text("task").notNull(),
    promptVersion: integer("prompt_version").notNull(),
    sensitivity: text("sensitivity", {
      enum: ["public", "confidential", "restricted"],
    }).notNull(),
    provider: text("provider"),
    model: text("model"),
    status: text("status", { enum: ["pending", "ok", "error"] }).notNull(),
    errorCode: text("error_code"),
    /** sha256 esadecimale dell'input serializzato. */
    inputHash: text("input_hash").notNull(),
    inputBytes: integer("input_bytes").notNull(),
    tokensIn: integer("tokens_in"),
    tokensOut: integer("tokens_out"),
    tokensCacheRead: integer("tokens_cache_read"),
    tokensCacheWrite: integer("tokens_cache_write"),
    /** Costo in micro-dollari (1e-6 USD): interi, niente float sui soldi. */
    costMicros: integer("cost_micros"),
    latencyMs: integer("latency_ms"),
    attempt: integer("attempt").notNull().default(1),
    requestId: text("request_id").notNull(),
    idempotencyKey: text("idempotency_key"),
    /** Output JSON in chiaro SOLO per sensitivity = public. */
    outputJson: text("output_json"),
    outputHash: text("output_hash"),
    createdAt: text("created_at").notNull(),
    createdBy: text("created_by").references(() => users.id),
  },
  (table) => ({
    tenantCreatedIdx: index("ai_requests_tenant_created_idx").on(table.tenantId, table.createdAt),
    tenantTaskCreatedIdx: index("ai_requests_tenant_task_created_idx").on(
      table.tenantId,
      table.task,
      table.createdAt
    ),
    outputOnlyPublicCheck: check(
      "ai_requests_output_only_public",
      sql`output_json IS NULL OR sensitivity = 'public'`
    ),
  })
);

/** Impostazioni AI per tenant: consenso, budget, kill switch locale. */
export const tenantAiSettings = sqliteTable(
  "tenant_ai_settings",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    aiEnabled: integer("ai_enabled", { mode: "boolean" }).notNull().default(true),
    /** Consenso all'invio di dati `confidential` a provider esterni (G-07). */
    allowExternalConfidential: integer("allow_external_confidential", { mode: "boolean" })
      .notNull()
      .default(false),
    externalConsentAt: text("external_consent_at"),
    externalConsentBy: text("external_consent_by").references(() => users.id),
    /** Budget mensile in centesimi; null = usa il limite del piano (ai.monthly_budget_cents). */
    monthlyBudgetCents: integer("monthly_budget_cents"),
    budgetMode: text("budget_mode", { enum: ["soft", "hard"] }).notNull().default("hard"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    createdBy: text("created_by").references(() => users.id),
    updatedBy: text("updated_by").references(() => users.id),
    deletedAt: text("deleted_at"),
  },
  (table) => ({
    tenantUdx: uniqueIndex("tenant_ai_settings_tenant_udx").on(table.tenantId),
  })
);

export type AiRequest = typeof aiRequests.$inferSelect;
export type TenantAiSettings = typeof tenantAiSettings.$inferSelect;
