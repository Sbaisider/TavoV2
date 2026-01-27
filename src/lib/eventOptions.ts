// src/lib/eventOptions.ts
/*
Shared TypeScript types and Zod schemas for event.options.pr
*/
import { z } from "zod";

/* ========== TYPES ========== */

export type EventPrMode = "FREE" | "INVITO";

export type PRPolicy = {
  enabled: boolean;
  mode: EventPrMode;
  maxPerInvite: number | null;
  maxPerList: number | null;
  closeAt: string | null; // ISO datetime string
  requireApproval: boolean;
};

export type PRAffiliate = {
  enabled: boolean;
  cap: number | null; // Capacità massima per questo PR affiliate
};

export type PRAffiliates = Record<string, PRAffiliate>; // userId -> PRAffiliate

export type PRInvite = {
  id: string; // UUID
  name: string;
  pax: number; // Numero di persone
  status: "PENDING" | "CONFIRMED" | "CHECKED_IN" | "NO_SHOW";
  note?: string | null;
  code: string; // Codice invito univoco
  createdAt: string; // ISO datetime string
};

export type PRList = {
  id: string; // UUID
  ownerUserId: string; // ID del PR user che ha creato la lista
  name: string;
  mode: EventPrMode;
  cap: number | null; // Capacità massima della lista
  closeAt: string | null; // ISO datetime string - scadenza iscrizioni
  status: "OPEN" | "CLOSED";
  invites: PRInvite[];
};

export type EventPrOptions = {
  enabled: boolean;
  policy: PRPolicy;
  affiliates: PRAffiliates;
  lists: PRList[];
};

/* ========== ZOD SCHEMAS ========== */

export const ZEventPrMode = z.enum(["FREE", "INVITO"]);

export const ZPRPolicy = z.object({
  enabled: z.boolean(),
  mode: ZEventPrMode,
  maxPerInvite: z.number().int().min(1).nullable(),
  maxPerList: z.number().int().min(1).nullable(),
  closeAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).nullable(),
  requireApproval: z.boolean(),
});

export const ZPRPolicyPatch = ZPRPolicy.partial();

export const ZPRAffiliate = z.object({
  enabled: z.boolean(),
  cap: z.number().int().min(1).nullable(),
});

export const ZAffiliatePatch = ZPRAffiliate.partial();

export const ZPRInviteStatus = z.enum(["PENDING", "CONFIRMED", "CHECKED_IN", "NO_SHOW"]);

export const ZPRInvite = z.object({
  id: z.string().uuid(),
  name: z.string().min(1, "Nome invito richiesto"),
  pax: z.number().int().min(1, "Numero persone deve essere >= 1"),
  status: ZPRInviteStatus,
  note: z.string().nullable().optional(),
  code: z.string().min(1, "Codice invito richiesto"),
  createdAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)),
});

export const ZPrInviteUpsert = z.object({
  id: z.string().uuid().optional(), // Se mancante, generato automaticamente
  name: z.string().min(1, "Nome invito richiesto"),
  pax: z.number().int().min(1, "Numero persone deve essere >= 1"),
  status: ZPRInviteStatus.default("PENDING"),
  note: z.string().nullable().optional(),
  code: z.string().min(1, "Codice invito richiesto").optional(), // Se mancante, generato automaticamente
  createdAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).optional(), // Se mancante, usa now()
});

export const ZPRListStatus = z.enum(["OPEN", "CLOSED"]);

export const ZPRList = z.object({
  id: z.string().uuid(),
  ownerUserId: z.string().uuid(),
  name: z.string().min(1, "Nome lista richiesto"),
  mode: ZEventPrMode,
  cap: z.number().int().min(1).nullable(),
  closeAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).nullable(),
  status: ZPRListStatus,
  invites: z.array(ZPRInvite),
});

export const ZPrListUpsert = z.object({
  id: z.string().uuid().optional(), // Se mancante, generato automaticamente
  ownerUserId: z.string().uuid().optional(), // Se mancante, deve essere fornito dal contesto (session.id)
  name: z.string().min(1, "Nome lista richiesto"),
  mode: ZEventPrMode.default("FREE"),
  cap: z.number().int().min(1).nullable().optional(),
  closeAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)).nullable().optional(),
  status: ZPRListStatus.default("OPEN"),
  invites: z.array(ZPrInviteUpsert).optional().default([]),
});

export const ZEventPrOptions = z.object({
  enabled: z.boolean(),
  policy: ZPRPolicy,
  affiliates: z.record(z.string(), ZPRAffiliate), // Record<userId, PRAffiliate>
  lists: z.array(ZPRList),
});

/* ========== HELPER FUNCTIONS ========== */

/**
 * Genera un codice invito univoco
 */
export function generateInviteCode(): string {
  // Genera codice alfanumerico casuale (es: "ABC123")
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Esclusi caratteri ambigui
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * Restituisce le opzioni PR di default
 */
export function defaultPrOptions(): EventPrOptions {
  return {
    enabled: false,
    policy: {
      enabled: false,
      mode: "FREE",
      maxPerInvite: null,
      maxPerList: null,
      closeAt: null,
      requireApproval: false,
    },
    affiliates: {},
    lists: [],
  };
}

/**
 * Tipo per i default PR a livello tenant
 */
export type TenantPrDefaults = {
  enabled: boolean;
  policy: PRPolicy;
};

/**
 * Restituisce i default PR del tenant o i default globali se non configurati
 */
export function getTenantPrDefaults(tenantOptions: any): TenantPrDefaults {
  if (tenantOptions?.prDefaults && typeof tenantOptions.prDefaults === "object") {
    const defaults = tenantOptions.prDefaults;
    return {
      enabled: defaults.enabled ?? false,
      policy: {
        enabled: defaults.policy?.enabled ?? false,
        mode: defaults.policy?.mode || "FREE",
        maxPerInvite: defaults.policy?.maxPerInvite ?? null,
        maxPerList: defaults.policy?.maxPerList ?? null,
        closeAt: defaults.policy?.closeAt ?? null,
        requireApproval: defaults.policy?.requireApproval ?? false,
      },
    };
  }
  // Default globali se non configurati
  return {
    enabled: false,
    policy: {
      enabled: false,
      mode: "FREE",
      maxPerInvite: null,
      maxPerList: null,
      closeAt: null,
      requireApproval: false,
    },
  };
}

/**
 * Crea EventPrOptions dai default del tenant
 */
export function createPrOptionsFromTenantDefaults(tenantDefaults: TenantPrDefaults): EventPrOptions {
  return {
    enabled: tenantDefaults.enabled,
    policy: tenantDefaults.policy,
    affiliates: {},
    lists: [],
  };
}

/**
 * Merge non distruttivo delle opzioni PR
 * Mantiene i valori esistenti e aggiorna solo i campi forniti nel patch
 */
export function mergePrOptions(prev: any, patch: any): EventPrOptions {
  const current = prev || defaultPrOptions();
  const update = patch || {};

  // Merge policy (se fornita)
  const mergedPolicy: PRPolicy = update.policy
    ? {
        ...current.policy,
        ...update.policy,
      }
    : current.policy;

  // Merge affiliates (se forniti)
  const mergedAffiliates: PRAffiliates = update.affiliates
    ? {
        ...current.affiliates,
        ...update.affiliates,
      }
    : current.affiliates;

  // Merge lists (se fornite)
  let mergedLists: PRList[] = current.lists || [];
  if (update.lists !== undefined) {
    // Se update.lists è un array, sostituisce completamente (per ora)
    // In futuro si può implementare merge più sofisticato per singole liste
    mergedLists = update.lists.map((list: any) => {
      // Genera ID se mancante
      const listId = list.id || crypto.randomUUID();

      // Genera ID per invites se mancanti
      const processedInvites = (list.invites || []).map((invite: any) => ({
        ...invite,
        id: invite.id || crypto.randomUUID(),
        code: invite.code || generateInviteCode(),
        createdAt: invite.createdAt || new Date().toISOString(),
        status: invite.status || "PENDING",
        note: invite.note || null,
      }));

      return {
        ...list,
        id: listId,
        ownerUserId: list.ownerUserId || current.lists?.find((l) => l.id === listId)?.ownerUserId || "",
        mode: list.mode || "FREE",
        status: list.status || "OPEN",
        invites: processedInvites,
      };
    });
  }

  return {
    enabled: update.enabled !== undefined ? update.enabled : current.enabled,
    policy: mergedPolicy,
    affiliates: mergedAffiliates,
    lists: mergedLists,
  };
}

/**
 * Valida e normalizza le opzioni PR usando Zod
 */
export function validatePrOptions(data: any): EventPrOptions {
  const result = ZEventPrOptions.safeParse(data);
  if (!result.success) {
    throw new Error(`Invalid PR options: ${result.error.errors[0].message}`);
  }
  return result.data;
}

/**
 * Valida e normalizza un patch di policy PR
 */
export function validatePrPolicyPatch(data: any): Partial<PRPolicy> {
  const result = ZPRPolicyPatch.safeParse(data);
  if (!result.success) {
    throw new Error(`Invalid PR policy patch: ${result.error.errors[0].message}`);
  }
  return result.data;
}

/**
 * Valida e normalizza un upsert di lista PR (per PR users)
 */
export function validatePrListUpsert(data: any, ownerUserId: string): PRList {
  const result = ZPrListUpsert.safeParse(data);
  if (!result.success) {
    throw new Error(`Invalid PR list upsert: ${result.error.errors[0].message}`);
  }

  const validated = result.data;

  // Genera ID se mancante
  const listId = validated.id || crypto.randomUUID();

  // Processa invites
  const processedInvites: PRInvite[] = (validated.invites || []).map((invite: any) => ({
    id: invite.id || crypto.randomUUID(),
    name: invite.name,
    pax: invite.pax,
    status: invite.status || "PENDING",
    note: invite.note || null,
    code: invite.code || generateInviteCode(),
    createdAt: invite.createdAt || new Date().toISOString(),
  }));

  return {
    id: listId,
    ownerUserId: validated.ownerUserId || ownerUserId,
    name: validated.name,
    mode: validated.mode || "FREE",
    cap: validated.cap ?? null,
    closeAt: validated.closeAt || null,
    status: validated.status || "OPEN",
    invites: processedInvites,
  };
}

/**
 * Valida e normalizza un upsert di invito PR
 */
export function validatePrInviteUpsert(data: any): PRInvite {
  const result = ZPrInviteUpsert.safeParse(data);
  if (!result.success) {
    throw new Error(`Invalid PR invite upsert: ${result.error.errors[0].message}`);
  }

  const validated = result.data;

  return {
    id: validated.id || crypto.randomUUID(),
    name: validated.name,
    pax: validated.pax,
    status: validated.status || "PENDING",
    note: validated.note || null,
    code: validated.code || generateInviteCode(),
    createdAt: validated.createdAt || new Date().toISOString(),
  };
}
