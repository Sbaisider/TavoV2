import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";

/**
 * Backward-compatible redirect from /app/club/layout-request:
 * - If user has exactly one club membership → redirect to /app/club/{clubSlug}/layout-request
 * - Otherwise → redirect to /app
 * Counts only club tenants (not personal workspace). Same logic as club/page.tsx, different target.
 */
export default async function ClubLayoutRequestRedirectPage() {
  const session = await requireSession();

  const memberships = await userTenantsRepo.findAllByUserId(session.uid);
  const clubSlugs: string[] = [];

  for (const m of memberships) {
    const tenant = await tenantsRepo.findById(m.tenantId);
    if (tenant?.type === "club") clubSlugs.push(tenant.slug);
  }

  if (clubSlugs.length === 1) {
    redirect(`/app/club/${clubSlugs[0]}/layout-request`);
  }

  redirect("/app");
}
