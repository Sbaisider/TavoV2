import { notFound } from "next/navigation";
import styles from "../../admin.module.css";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { MODULES } from "@/modules/core/entitlements/registry";
import { TenantDetailClient } from "./TenantDetailClient";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

/** Dettaglio tenant (TS-1.1): stato, piano, moduli e override gestibili dall'admin. */
export default async function AdminTenantDetailPage({ params }: Props) {
  const { id } = await params;
  const tenant = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, id) });
  if (!tenant) notFound();

  const modules = await db.query.tenantModules.findMany({
    where: and(eq(schema.tenantModules.tenantId, id), isNull(schema.tenantModules.deletedAt)),
    columns: { moduleKey: true, status: true },
  });
  const overrides = await db.query.tenantFeatureOverrides.findMany({
    where: and(
      eq(schema.tenantFeatureOverrides.tenantId, id),
      isNull(schema.tenantFeatureOverrides.deletedAt)
    ),
    columns: { id: true, featureKey: true, enabled: true, limitValue: true, reason: true },
  });
  const plans = await db.query.plans.findMany({
    where: isNull(schema.plans.deletedAt),
    columns: { code: true, name: true },
  });

  return (
    <main>
      <h1 className={styles.pageTitle}>
        {tenant.name} <span className={styles.tdMuted}>({tenant.slug})</span>
      </h1>
      <TenantDetailClient
        tenantId={tenant.id}
        initialStatus={tenant.status}
        initialPlan={tenant.plan}
        initialModules={modules}
        initialOverrides={overrides}
        plans={plans}
        moduleKeys={[...MODULES]}
      />
    </main>
  );
}
