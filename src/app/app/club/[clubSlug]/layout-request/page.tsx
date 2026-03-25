import { notFound, redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership, requireTenantRole } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as locationsRepo from "@/repos/locations.repo";
import { LayoutRequestFlow } from "./LayoutRequestFlow";

const SUBMIT_ROLES = ["owner", "manager"] as const;

type Props = { params: Promise<{ clubSlug: string }> };

export default async function LayoutRequestPage({ params }: Props) {
  const session = await requireSession();
  const { clubSlug } = await params;
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  if (tenant.type !== "club") redirect("/app");

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) redirect("/app");

  const submitCtx = await requireTenantRole(tenant.id, session, SUBMIT_ROLES);
  const canSubmit = submitCtx !== null;

  const locationRows = await locationsRepo.listByTenantId(tenant.id);
  const locations = locationRows.map((l) => ({ id: l.id, name: l.name }));

  return (
    <LayoutRequestFlow clubSlug={clubSlug} canSubmit={canSubmit} locations={locations} />
  );
}
