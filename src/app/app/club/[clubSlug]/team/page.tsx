import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership, requireApproverRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { listMembers, listPendingInvites } from "@/services/members.service";
import { listOperators, listDevices } from "@/services/devices.service";
import * as locationsRepo from "@/repos/locations.repo";
import { TeamClient } from "./TeamClient";
import { TeamOperators } from "./TeamOperators";
import { TeamDevices } from "./TeamDevices";

type Props = { params: Promise<{ clubSlug: string }> };

/**
 * Team del club (RBAC R6): elenco membri, invito, cambio ruolo, revoca.
 * Solo approver (owner/admin/manager). Prima pagina SSR, mutazioni via API.
 */
export default async function ClubTeamPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx || !requireApproverRole(ctx.membership.role)) notFound();

  const [members, pendingInvites, operators, devices, locations] = await Promise.all([
    listMembers(tenant.id),
    listPendingInvites(tenant.id),
    listOperators(tenant.id),
    listDevices(tenant.id),
    locationsRepo.listByTenantId(tenant.id),
  ]);

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Team</h1>
      <p className={styles.pageDesc}>
        Gestisci i membri del locale: invita nuove persone, cambia ruolo o revoca l&apos;accesso.
      </p>
      <TeamClient
        clubSlug={clubSlug}
        actorRole={ctx.membership.role}
        actorUserId={session.uid}
        initialMembers={members}
        initialInvites={pendingInvites}
        locations={locations.map((l) => ({ id: l.id, name: l.name }))}
      />
      <TeamOperators
        clubSlug={clubSlug}
        actorRole={ctx.membership.role}
        initialOperators={operators}
        locations={locations.map((l) => ({ id: l.id, name: l.name }))}
      />
      <TeamDevices clubSlug={clubSlug} initialDevices={devices} />
    </main>
  );
}
