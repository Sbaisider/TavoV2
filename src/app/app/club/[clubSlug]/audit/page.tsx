import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership, requireApproverRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { listAuditLogForTenant } from "@/services/audit-log.service";
import { AuditClient } from "./AuditClient";

type Props = { params: Promise<{ clubSlug: string }> };

/**
 * Audit log del club (F8 I.4): chi ha fatto cosa e quando. Read-only,
 * solo approver (owner/admin/manager). Prima pagina SSR, filtri client.
 */
export default async function ClubAuditPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx || !requireApproverRole(ctx.membership.role)) notFound();

  const initialData = await listAuditLogForTenant(tenant.id);

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Audit</h1>
      <p className={styles.pageDesc}>
        Cronologia delle operazioni del locale: approvazioni, check-in, serate, ordini.
      </p>
      <AuditClient clubSlug={clubSlug} initialData={initialData} />
    </main>
  );
}
