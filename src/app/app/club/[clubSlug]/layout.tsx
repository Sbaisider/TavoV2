import { redirect, notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import { requireModule, EntitlementErrorCode } from "@/modules/core/entitlements/entitlements.service";
import { ClubCollapsibleShell } from "../ClubCollapsibleShell";
import { ModuleGatePage } from "./ModuleGatePage";

type Props = {
  children: React.ReactNode;
  params: Promise<{ clubSlug: string }>;
};

/**
 * Slug-based club layout: resolves clubSlug → tenant, requires club type and membership.
 * TS-1.1 (G-02/G-03): dopo la membership verifica lo stato del tenant e il modulo club
 * (tenant sospeso → pagina "account sospeso"; modulo non attivo → "non incluso nel piano").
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

  const moduleCheck = await requireModule(tenant.id, "club");
  if (!moduleCheck.ok) {
    const kind =
      moduleCheck.code === EntitlementErrorCode.TENANT_SUSPENDED ? "suspended" : "module-not-active";
    return <ModuleGatePage kind={kind} clubName={tenant.name} />;
  }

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
