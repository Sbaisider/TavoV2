import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { SERATA_OPERATIONAL_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import * as formatsRepo from "@/repos/formats.repo";
import { SerateListClient } from "./SerateListClient";
import serateDash from "@/modules/club/reservations/ui/SerateList.module.css";

type Props = { params: Promise<{ clubSlug: string }> };

export default async function SeratePage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const [events, formats] = await Promise.all([
    eventsRepo.listByTenantId(tenant.id),
    formatsRepo.listByTenantId(tenant.id),
  ]);
  const canManage = SERATA_OPERATIONAL_ROLES.includes(ctx.membership.role as (typeof SERATA_OPERATIONAL_ROLES)[number]);

  return (
    <div className={serateDash.page}>
      <SerateListClient
        clubSlug={clubSlug}
        tenantId={tenant.id}
        initialEvents={events}
        initialFormats={formats}
        canManage={canManage}
      />
    </div>
  );
}
