import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { FLOORPLAN_CONFIG_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import { getFloorplanCapabilityForTenant } from "@/services/floorplan-capabilities.service";
import { PiantineListClient } from "./PiantineListClient";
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

  return (
    <>
      <h1 className={`h1 ${styles.pageTitle}`}>Piantine</h1>
      <p className={styles.pageDesc}>
        Le piantine assegnate al club dal platform admin. Puoi consultarle: la geometria e la configurazione base non sono modificabili da questa sezione.
      </p>
      <PiantineListClient
        clubSlug={clubSlug}
        canManage={canManage}
        floorplanCapabilityState={capability.state}
      />
    </>
  );
}
