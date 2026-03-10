import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSessionFromCookies } from "@/lib/auth";
import * as userTenantsRepo from "@/repos/userTenants.repo";

/**
 * Console layout: allow only if admin OR has at least one tenant membership.
 * Middleware already enforces login and admin for /console/admin/*.
 */
export default async function ConsoleLayout({
  children,
}: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const session = await getSessionFromCookies(cookieStore);
  if (!session) redirect("/accedi");
  if (session.role === "admin") return <>{children}</>;
  const memberships = await userTenantsRepo.findAllByUserId(session.uid);
  if (memberships.length === 0) redirect("/app");
  return <>{children}</>;
}
