import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import * as userTenantsRepo from "@/repos/userTenants.repo";
import * as tenantsRepo from "@/repos/tenants.repo";

/**
 * Backward-compatible redirect from /app/club:
 * - If user has exactly one club membership → redirect to /app/club/{clubSlug}
 * - Otherwise (zero clubs, or multiple clubs, or only personal) → redirect to /app
 * Does not count personal workspace; only tenants with type === "club".
 */
export default async function ClubRedirectPage() {
  const session = await requireSession();

  const memberships = await userTenantsRepo.findAllByUserId(session.uid);
  const clubSlugs: string[] = [];

  for (const m of memberships) {
    const tenant = await tenantsRepo.findById(m.tenantId);
    if (tenant?.type === "club") clubSlugs.push(tenant.slug);
  }

  if (clubSlugs.length === 1) {
    redirect(`/app/club/${clubSlugs[0]}`);
  }

  redirect("/app");
}
