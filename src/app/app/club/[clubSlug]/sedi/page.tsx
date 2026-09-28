import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { SERATA_OPERATIONAL_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as locationsRepo from "@/repos/locations.repo";
import { SediClient } from "./SediClient";
import styles from "@/modules/club/ui/club.module.css";

type Props = { params: Promise<{ clubSlug: string }> };

export default async function SediPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const initialLocations = await locationsRepo.listByTenantId(tenant.id);
  const canManage = SERATA_OPERATIONAL_ROLES.includes(ctx.membership.role as (typeof SERATA_OPERATIONAL_ROLES)[number]);

  return (
    <>
      <h1 className={styles.dashTitle} style={{ marginBottom: "var(--space-6)" }}>Sedi</h1>
      <SediClient
        clubSlug={clubSlug}
        tenantId={tenant.id}
        initialLocations={initialLocations}
        canManage={canManage}
      />
    </>
  );
}
