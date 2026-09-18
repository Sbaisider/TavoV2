/**
 * Registro tipizzato di moduli, feature e limiti (TS-1.1, G-02).
 *
 * Unica fonte delle chiavi: qui e solo qui. Le tabelle plan_modules /
 * plan_features / tenant_modules / tenant_feature_overrides referenziano
 * queste chiavi come stringhe; il typecheck impedisce refusi nel codice.
 * Convenzione: minuscolo con punto (club.floorplan, users.max, ai.enabled).
 *
 * Nessun import server: il registro è usabile anche da codice client
 * (FeatureGate, navigazione) senza trascinarsi dietro il DB.
 */

/** Moduli vendibili. restaurant e hotel sono riservati (TS-7, TS-8). */
export const MODULES = ["core", "club", "restaurant", "hotel"] as const;
export type ModuleKey = (typeof MODULES)[number];

/** Feature on/off per piano, con eventuale override per tenant. */
export const FEATURES = [
  "club.floorplan",
  "club.ocr_bolle",
  "core.analytics.export",
  "ai.enabled",
  "ai.provider.anthropic",
  "ai.provider.openai",
  "ai.provider.local",
] as const;
export type FeatureKey = (typeof FEATURES)[number];

/** Limiti numerici per piano; valore null/assente = illimitato. */
export const LIMITS = [
  "users.max",
  "locations.max",
  "staff.max",
  "reservations.monthly_max",
  "events.monthly_max",
  "storage.max_mb",
  "ai.monthly_budget_cents",
] as const;
export type LimitKey = (typeof LIMITS)[number];

export function isModuleKey(value: string): value is ModuleKey {
  return (MODULES as readonly string[]).includes(value);
}

export function isFeatureKey(value: string): value is FeatureKey {
  return (FEATURES as readonly string[]).includes(value);
}

export function isLimitKey(value: string): value is LimitKey {
  return (LIMITS as readonly string[]).includes(value);
}

/**
 * Modulo implicato da una chiave feature/limite: il prefisso prima del primo
 * punto, se è un modulo del registro (club.floorplan → club). Le chiavi ai.*
 * e quelle senza prefisso-modulo appartengono al Core.
 */
export function moduleForKey(key: FeatureKey | LimitKey): ModuleKey {
  const prefix = key.split(".")[0];
  return isModuleKey(prefix) ? prefix : "core";
}
