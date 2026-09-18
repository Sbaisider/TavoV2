/**
 * Servizio entitlement (TS-1.1, G-02/G-03).
 *
 * Regola: modulo non venduto = modulo inaccessibile. Lo stato del tenant vince
 * su tutto (suspended/cancelled → TENANT_SUSPENDED 423). I moduli attivi
 * vengono da tenant_modules (status active/trial non scaduti); feature e
 * limiti dal piano del tenant (plans/plan_features via tenants.plan) con
 * gli override per tenant (tenant_feature_overrides non scaduti).
 *
 * Limite assente o null = illimitato. Piano sconosciuto = nessuna feature e
 * nessun limite: i moduli restano governati SOLO da tenant_modules.
 *
 * La cache per richiesta arriva con il contesto AsyncLocalStorage di TS-1.2
 * (withTenantRoute): qui ogni chiamata legge il DB, i punti di enforcement
 * attuali fanno una sola chiamata per request.
 */
import { db } from "@/db";
import * as schema from "@/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import {
  type FeatureKey,
  type LimitKey,
  type ModuleKey,
  moduleForKey,
} from "./registry";

export const EntitlementErrorCode = {
  TENANT_NOT_FOUND: "TENANT_NOT_FOUND",
  TENANT_SUSPENDED: "TENANT_SUSPENDED",
  MODULE_NOT_ACTIVE: "MODULE_NOT_ACTIVE",
  FEATURE_NOT_INCLUDED: "FEATURE_NOT_INCLUDED",
  LIMIT_REACHED: "LIMIT_REACHED",
} as const;
export type EntitlementErrorCode =
  (typeof EntitlementErrorCode)[keyof typeof EntitlementErrorCode];

/** Status HTTP standard per ogni esito negativo (G-02/G-03). */
export const ENTITLEMENT_HTTP_STATUS: Record<EntitlementErrorCode, number> = {
  TENANT_NOT_FOUND: 404,
  TENANT_SUSPENDED: 423,
  MODULE_NOT_ACTIVE: 403,
  FEATURE_NOT_INCLUDED: 403,
  LIMIT_REACHED: 409,
};

export type TenantEntitlements = {
  tenantId: string;
  tenantStatus: string;
  planCode: string;
  /** Moduli con attivazione valida (active o trial non scaduto). */
  activeModules: ReadonlySet<ModuleKey>;
  /** Feature effettive: piano + override (enabled non-null vince). */
  features: ReadonlyMap<FeatureKey, boolean>;
  /** Limiti effettivi: piano + override; assente o null = illimitato. */
  limits: ReadonlyMap<LimitKey, number | null>;
};

export type EntitlementDenial = {
  ok: false;
  code: EntitlementErrorCode;
  httpStatus: number;
  /** Valore del limite superato (solo LIMIT_REACHED). */
  limitValue?: number;
};
export type EntitlementGrant = { ok: true; entitlements: TenantEntitlements };
export type EntitlementResult = EntitlementGrant | EntitlementDenial;

function denial(code: EntitlementErrorCode, limitValue?: number): EntitlementDenial {
  return { ok: false, code, httpStatus: ENTITLEMENT_HTTP_STATUS[code], ...(limitValue !== undefined ? { limitValue } : {}) };
}

function notExpired(expiresAt: string | null, nowIso: string): boolean {
  return expiresAt == null || expiresAt > nowIso;
}

/** Carica gli entitlement effettivi del tenant; null se il tenant non esiste. */
export async function getForTenant(tenantId: string): Promise<TenantEntitlements | null> {
  const tenant = await db.query.tenants.findFirst({
    where: eq(schema.tenants.id, tenantId),
    columns: { id: true, status: true, plan: true },
  });
  if (!tenant) return null;

  const nowIso = new Date().toISOString();

  const moduleRows = await db.query.tenantModules.findMany({
    where: and(eq(schema.tenantModules.tenantId, tenantId), isNull(schema.tenantModules.deletedAt)),
    columns: { moduleKey: true, status: true, expiresAt: true },
  });
  const activeModules = new Set<ModuleKey>();
  for (const m of moduleRows) {
    const valid =
      (m.status === "active" || m.status === "trial") && notExpired(m.expiresAt, nowIso);
    if (valid) activeModules.add(m.moduleKey as ModuleKey);
  }

  const features = new Map<FeatureKey, boolean>();
  const limits = new Map<LimitKey, number | null>();

  const plan = await db.query.plans.findFirst({
    where: and(eq(schema.plans.code, tenant.plan), isNull(schema.plans.deletedAt)),
    columns: { id: true },
  });
  if (plan) {
    const planFeatureRows = await db.query.planFeatures.findMany({
      where: and(eq(schema.planFeatures.planId, plan.id), isNull(schema.planFeatures.deletedAt)),
      columns: { featureKey: true, enabled: true, limitValue: true },
    });
    for (const f of planFeatureRows) {
      features.set(f.featureKey as FeatureKey, f.enabled);
      if (f.limitValue !== null) limits.set(f.featureKey as LimitKey, f.limitValue);
    }
  }

  const overrideRows = await db.query.tenantFeatureOverrides.findMany({
    where: and(
      eq(schema.tenantFeatureOverrides.tenantId, tenantId),
      isNull(schema.tenantFeatureOverrides.deletedAt)
    ),
    columns: { featureKey: true, enabled: true, limitValue: true, expiresAt: true },
  });
  for (const o of overrideRows) {
    if (!notExpired(o.expiresAt, nowIso)) continue;
    if (o.enabled !== null) features.set(o.featureKey as FeatureKey, o.enabled);
    if (o.limitValue !== null) limits.set(o.featureKey as LimitKey, o.limitValue);
  }

  return {
    tenantId,
    tenantStatus: tenant.status,
    planCode: tenant.plan,
    activeModules,
    features,
    limits,
  };
}

function guardTenant(ent: TenantEntitlements | null): EntitlementDenial | null {
  if (!ent) return denial(EntitlementErrorCode.TENANT_NOT_FOUND);
  if (ent.tenantStatus === "suspended" || ent.tenantStatus === "cancelled") {
    return denial(EntitlementErrorCode.TENANT_SUSPENDED);
  }
  return null;
}

/** Tenant attivo E modulo attivo, altrimenti TENANT_SUSPENDED / MODULE_NOT_ACTIVE. */
export async function requireModule(
  tenantId: string,
  moduleKey: ModuleKey
): Promise<EntitlementResult> {
  const ent = await getForTenant(tenantId);
  const blocked = guardTenant(ent);
  if (blocked) return blocked;
  if (!ent!.activeModules.has(moduleKey)) {
    return denial(EntitlementErrorCode.MODULE_NOT_ACTIVE);
  }
  return { ok: true, entitlements: ent! };
}

/**
 * Come requireModule sul modulo implicato dalla chiave, più il flag feature
 * (piano + override). Feature non presente nel piano = non inclusa.
 */
export async function requireFeature(
  tenantId: string,
  featureKey: FeatureKey
): Promise<EntitlementResult> {
  const moduleCheck = await requireModule(tenantId, moduleForKey(featureKey));
  if (!moduleCheck.ok) return moduleCheck;
  if (moduleCheck.entitlements.features.get(featureKey) !== true) {
    return denial(EntitlementErrorCode.FEATURE_NOT_INCLUDED);
  }
  return moduleCheck;
}

/**
 * Verifica che currentCount possa crescere di 1 sotto il limite del piano.
 * Limite assente o null = illimitato. Tenant sospeso → TENANT_SUSPENDED.
 */
export async function checkLimit(
  tenantId: string,
  limitKey: LimitKey,
  currentCount: number
): Promise<EntitlementResult> {
  const ent = await getForTenant(tenantId);
  const blocked = guardTenant(ent);
  if (blocked) return blocked;
  const limit = ent!.limits.get(limitKey);
  if (limit != null && currentCount >= limit) {
    return denial(EntitlementErrorCode.LIMIT_REACHED, limit);
  }
  return { ok: true, entitlements: ent! };
}
