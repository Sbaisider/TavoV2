// src/lib/featureGuards.ts
import { db } from "@/lib/db";
import { tenantFeatures } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { HttpError } from "@/app/api/utils/errors";

/**
 * Require that the tenant has the given feature enabled.
 * Throws HttpError 403 FEATURE_DISABLED if not enabled or not found.
 */
export async function requireTenantFeature(
  tenantId: string,
  featureKey: string
): Promise<void> {
  const row = await db
    .select({ enabled: tenantFeatures.enabled })
    .from(tenantFeatures)
    .where(
      and(
        eq(tenantFeatures.tenantId, tenantId),
        eq(tenantFeatures.featureKey, featureKey)
      )
    )
    .limit(1);

  const enabled = row[0]?.enabled ?? false;
  if (!enabled) {
    throw new HttpError(
      403,
      "FEATURE_DISABLED",
      "Feature non abilitata per questo tenant"
    );
  }
}
