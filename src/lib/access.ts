/**
 * Post-login access decision: where to redirect the user.
 * Used by login callback / client after successful login.
 */
import * as platformAdminsRepo from "@/repos/platformAdmins.repo";
import * as userTenantsRepo from "@/repos/userTenants.repo";

export type PostLoginRedirect =
  | { path: "/app/admin"; reason: "admin" }
  | { path: "/app"; reason: "member" }
  | { path: "/app"; reason: "customer_only" };

/**
 * Resolve redirect destination after login.
 * - Platform admin -> /app/admin
 * - Has at least one tenant membership -> /app
 * - Customer-only (no memberships) -> /app
 */
export async function getPostLoginRedirect(userId: string): Promise<PostLoginRedirect> {
  const isAdmin = await platformAdminsRepo.isPlatformAdmin(userId);
  if (isAdmin) return { path: "/app/admin", reason: "admin" };

  const memberships = await userTenantsRepo.findAllByUserId(userId);
  if (memberships.length > 0) return { path: "/app", reason: "member" };

  return { path: "/app", reason: "customer_only" };
}
