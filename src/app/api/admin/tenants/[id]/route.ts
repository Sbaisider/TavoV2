import { NextRequest, NextResponse } from "next/server";
import { jsonSuccess, jsonErrorStructured } from "@/lib/api-response";
import { getOrCreateRequestId } from "@/lib/request-id";
import { requireFreshAuth } from "@/lib/auth-guards";
import { requireAdmin } from "@/lib/admin-guard";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { randomUUID } from "crypto";
import { recordPlatformEvent } from "@/repos/auditLog.repo";
import {
  MODULES,
  isModuleKey,
  isFeatureKey,
  isLimitKey,
} from "@/modules/core/entitlements/registry";

export const runtime = "nodejs";

const TENANT_STATUSES = ["trial", "active", "past_due", "suspended", "cancelled"] as const;
const MODULE_STATUSES = ["active", "trial", "suspended", "disabled"] as const;

type Params = { params: Promise<{ id: string }> };

async function loadTenantFull(id: string) {
  const tenant = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, id) });
  if (!tenant) return null;
  const modules = await db.query.tenantModules.findMany({
    where: and(eq(schema.tenantModules.tenantId, id), isNull(schema.tenantModules.deletedAt)),
  });
  const overrides = await db.query.tenantFeatureOverrides.findMany({
    where: and(
      eq(schema.tenantFeatureOverrides.tenantId, id),
      isNull(schema.tenantFeatureOverrides.deletedAt)
    ),
  });
  const plans = await db.query.plans.findMany({ where: isNull(schema.plans.deletedAt) });
  return { tenant, modules, overrides, plans, moduleKeys: MODULES };
}

/** GET /api/admin/tenants/[id] — dettaglio tenant con moduli, override e piani. */
export async function GET(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }
  const admin = await requireAdmin(auth.session);
  if (!admin.allowed) {
    return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso riservato agli amministratori", requestId), { status: 403 });
  }
  const { id } = await params;
  const data = await loadTenantFull(id);
  if (!data) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Tenant non trovato", requestId), { status: 404 });
  }
  return NextResponse.json(jsonSuccess(data, requestId));
}

/**
 * PATCH /api/admin/tenants/[id] — modifica stato, piano, moduli e override.
 * Ogni modifica applicata produce una riga di audit (platform.tenant_updated).
 *
 * Body (tutti i campi opzionali):
 *   { status?, plan?, modules?: { [moduleKey]: moduleStatus },
 *     setOverride?: { featureKey, enabled?: boolean|null, limitValue?: number|null, reason? },
 *     removeOverrideId?: string }
 */
export async function PATCH(request: NextRequest, { params }: Params) {
  const requestId = getOrCreateRequestId(request.headers);
  const auth = await requireFreshAuth(request);
  if (!auth.session) {
    return NextResponse.json(jsonErrorStructured("UNAUTHORIZED", "Sessione richiesta", requestId), { status: 401 });
  }
  const admin = await requireAdmin(auth.session);
  if (!admin.allowed) {
    return NextResponse.json(jsonErrorStructured("FORBIDDEN", "Accesso riservato agli amministratori", requestId), { status: 403 });
  }
  const { id } = await params;
  const tenant = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, id) });
  if (!tenant) {
    return NextResponse.json(jsonErrorStructured("NOT_FOUND", "Tenant non trovato", requestId), { status: 404 });
  }

  let body: {
    status?: string;
    plan?: string;
    modules?: Record<string, string>;
    setOverride?: { featureKey?: string; enabled?: boolean | null; limitValue?: number | null; reason?: string };
    removeOverrideId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(jsonErrorStructured("BAD_REQUEST", "Corpo JSON non valido", requestId), { status: 400 });
  }

  const actorUserId = auth.session.uid;
  const nowIso = new Date().toISOString();
  const applied: Record<string, unknown> = {};

  if (body.status !== undefined) {
    if (!(TENANT_STATUSES as readonly string[]).includes(body.status)) {
      return NextResponse.json(jsonErrorStructured("VALIDATION_ERROR", "Stato tenant non valido", requestId), { status: 400 });
    }
    await db
      .update(schema.tenants)
      .set({ status: body.status as (typeof TENANT_STATUSES)[number] })
      .where(eq(schema.tenants.id, id));
    await recordPlatformEvent({
      tenantId: id, actorUserId, action: "platform.tenant_status_changed",
      entityType: "tenant", entityId: id, meta: { from: tenant.status, to: body.status },
    });
    applied.status = body.status;
  }

  if (body.plan !== undefined) {
    const plan = await db.query.plans.findFirst({
      where: and(eq(schema.plans.code, body.plan), isNull(schema.plans.deletedAt)),
      columns: { code: true },
    });
    if (!plan) {
      return NextResponse.json(jsonErrorStructured("VALIDATION_ERROR", "Piano inesistente", requestId), { status: 400 });
    }
    await db.update(schema.tenants).set({ plan: body.plan }).where(eq(schema.tenants.id, id));
    await recordPlatformEvent({
      tenantId: id, actorUserId, action: "platform.tenant_plan_changed",
      entityType: "tenant", entityId: id, meta: { from: tenant.plan, to: body.plan },
    });
    applied.plan = body.plan;
  }

  if (body.modules) {
    for (const [moduleKey, moduleStatus] of Object.entries(body.modules)) {
      if (!isModuleKey(moduleKey) || !(MODULE_STATUSES as readonly string[]).includes(moduleStatus)) {
        return NextResponse.json(jsonErrorStructured("VALIDATION_ERROR", `Modulo o stato non valido: ${moduleKey}`, requestId), { status: 400 });
      }
      const existing = await db.query.tenantModules.findFirst({
        where: and(
          eq(schema.tenantModules.tenantId, id),
          eq(schema.tenantModules.moduleKey, moduleKey),
          isNull(schema.tenantModules.deletedAt)
        ),
        columns: { id: true, status: true },
      });
      if (existing) {
        await db
          .update(schema.tenantModules)
          .set({ status: moduleStatus as (typeof MODULE_STATUSES)[number], updatedAt: nowIso, updatedBy: actorUserId })
          .where(eq(schema.tenantModules.id, existing.id));
      } else {
        await db.insert(schema.tenantModules).values({
          id: randomUUID(),
          tenantId: id,
          moduleKey,
          status: moduleStatus as (typeof MODULE_STATUSES)[number],
          activatedAt: nowIso,
          source: "manual",
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: actorUserId,
        });
      }
      await recordPlatformEvent({
        tenantId: id, actorUserId, action: "platform.tenant_module_changed",
        entityType: "tenant_module", entityId: `${id}:${moduleKey}`,
        meta: { moduleKey, from: existing?.status ?? null, to: moduleStatus },
      });
    }
    applied.modules = body.modules;
  }

  if (body.setOverride) {
    const { featureKey } = body.setOverride;
    if (!featureKey || (!isFeatureKey(featureKey) && !isLimitKey(featureKey))) {
      return NextResponse.json(jsonErrorStructured("VALIDATION_ERROR", "featureKey non valida (deve stare nel registro)", requestId), { status: 400 });
    }
    const existing = await db.query.tenantFeatureOverrides.findFirst({
      where: and(
        eq(schema.tenantFeatureOverrides.tenantId, id),
        eq(schema.tenantFeatureOverrides.featureKey, featureKey),
        isNull(schema.tenantFeatureOverrides.deletedAt)
      ),
      columns: { id: true },
    });
    const values = {
      enabled: body.setOverride.enabled ?? null,
      limitValue: body.setOverride.limitValue ?? null,
      reason: body.setOverride.reason?.trim() || null,
      updatedAt: nowIso,
      updatedBy: actorUserId,
    };
    if (existing) {
      await db.update(schema.tenantFeatureOverrides).set(values).where(eq(schema.tenantFeatureOverrides.id, existing.id));
    } else {
      await db.insert(schema.tenantFeatureOverrides).values({
        id: randomUUID(),
        tenantId: id,
        featureKey,
        ...values,
        createdAt: nowIso,
        createdBy: actorUserId,
      });
    }
    await recordPlatformEvent({
      tenantId: id, actorUserId, action: "platform.tenant_override_set",
      entityType: "tenant_feature_override", entityId: `${id}:${featureKey}`,
      meta: { featureKey, enabled: values.enabled, limitValue: values.limitValue, reason: values.reason },
    });
    applied.setOverride = featureKey;
  }

  if (body.removeOverrideId) {
    const existing = await db.query.tenantFeatureOverrides.findFirst({
      where: and(
        eq(schema.tenantFeatureOverrides.id, body.removeOverrideId),
        eq(schema.tenantFeatureOverrides.tenantId, id)
      ),
      columns: { id: true, featureKey: true },
    });
    if (existing) {
      await db
        .update(schema.tenantFeatureOverrides)
        .set({ deletedAt: nowIso, updatedAt: nowIso, updatedBy: actorUserId })
        .where(eq(schema.tenantFeatureOverrides.id, existing.id));
      await recordPlatformEvent({
        tenantId: id, actorUserId, action: "platform.tenant_override_removed",
        entityType: "tenant_feature_override", entityId: existing.id,
        meta: { featureKey: existing.featureKey },
      });
      applied.removeOverrideId = existing.id;
    }
  }

  const data = await loadTenantFull(id);
  return NextResponse.json(jsonSuccess({ applied, ...data }, requestId));
}
