import { redirect, notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { ClubCollapsibleShell } from "../ClubCollapsibleShell";

type Props = {
  children: React.ReactNode;
  params: Promise<{ clubSlug: string }>;
};

/**
 * Slug-based club layout: resolves clubSlug → tenant, requires club type and membership.
 * Renders the same club shell (header + sidebar nav) as before; used for /app/club/[clubSlug]/*.
 */
export default async function ClubSlugLayout({ children, params }: Props) {
  const session = await requireSession();
  const { clubSlug } = await params;

  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  if (tenant.type !== "club") redirect("/app");

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) redirect("/app");

  return (
    <ClubCollapsibleShell
      clubSlug={clubSlug}
      clubName={tenant.name}
      isPinOperator={session.via === "pin"}
    >
      {children}
    </ClubCollapsibleShell>
  );
}
