import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as pickListsService from "@/services/pick-lists.service";
import { MagazzinoTabsNav } from "../MagazzinoTabsNav";
import { DistinteClient } from "./DistinteClient";

type Props = { params: Promise<{ clubSlug: string }> };

const WRITE_ROLES = new Set(["owner", "admin", "manager"]);

/**
 * Distinte di prelievo (TS-2.4 punto 2): «porta 4 Grey Goose al Bar Musa».
 * La pagina RSC carica le distinte del tenant; la spunta di ogni riga (e il
 * conseguente trasferimento centrale→zona) vive nel client.
 */
export default async function MagazzinoDistintePage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const canEdit = WRITE_ROLES.has(ctx.membership.role);

  const initialLists = await pickListsService.listPickLists(tenant.id);

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Magazzino</h1>
      <MagazzinoTabsNav clubSlug={clubSlug} />
      <div className={styles.clubTabContent}>
        <DistinteClient clubSlug={clubSlug} canEdit={canEdit} initialLists={initialLists} />
      </div>
    </main>
  );
}
