import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as locationsRepo from "@/repos/locations.repo";
import { getFloorplanCapabilityForTenant } from "@/services/floorplan-capabilities.service";
import { PiantineListClient } from "./PiantineListClient";
import { PiantineHeader } from "./PiantineHeader";
import styles from "../../club.module.css";

type Props = { params: Promise<{ clubSlug: string }> };

export default async function PiantinePage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const canManage = FLOORPLAN_CONFIG_ROLES.includes(
    ctx.membership.role as (typeof FLOORPLAN_CONFIG_ROLES)[number]
  );

  const capability = await getFloorplanCapabilityForTenant(tenant.id);
  const locations = await locationsRepo.listByTenantId(tenant.id);

  return (
    <>
      <PiantineHeader
        clubSlug={clubSlug}
        canManage={canManage}
        locations={locations.map((l) => ({ id: l.id, name: l.name }))}
      />
      <PiantineListClient
        clubSlug={clubSlug}
        canManage={canManage}
        floorplanCapabilityState={capability.state}
      />
    </>
  );
}
