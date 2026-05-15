import { requireSession } from "@/lib/auth";
import { PersonalShell } from "./PersonalShell";

/**
 * Layout della Customer Area /app/personal — replica il pattern della dashboard
 * /app/club/[clubSlug]: header sticky + sidebar fissa a sinistra + main a destra.
 *
 * Server component: enforce della sessione, poi delega tutto il render alla shell client.
 */
export default async function PersonalLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return <PersonalShell>{children}</PersonalShell>;
}
