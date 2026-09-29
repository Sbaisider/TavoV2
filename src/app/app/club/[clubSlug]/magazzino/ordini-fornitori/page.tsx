import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import { FINANCE_READ_ROLES } from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as orderProposalsService from "@/services/order-proposals.service";
import { MagazzinoTabsNav } from "../MagazzinoTabsNav";
import {
  OrdiniFornitoriClient,
  type OrderProposalReportWithText,
} from "./OrdiniFornitoriClient";

type Props = { params: Promise<{ clubSlug: string }> };

export default async function OrdiniFornitoriPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  // TS-2.4 punto 4: la proposta d'ordine espone i prezzi d'acquisto → stesso
  // gate FINANCE_READ_ROLES della GET order-proposals e della pagina report.
  if (!(FINANCE_READ_ROLES as readonly string[]).includes(ctx.membership.role)) {
    return (
      <main className={styles.main}>
        <h1 className={styles.pageTitle}>Magazzino</h1>
        <MagazzinoTabsNav clubSlug={clubSlug} />
        <div className={styles.clubTabContent}>
          <p>Ordini fornitori riservati ai ruoli owner, amministratore e manager.</p>
        </div>
      </main>
    );
  }

  // Primo render server-side sull'orizzonte settimana. I gruppi del service
  // non hanno messageText (lo aggiunge la GET order-proposals): qui lo
  // costruiamo noi, così il bottone "Copia messaggio" funziona subito senza
  // aspettare il primo fetch client.
  const initial = await orderProposalsService.getOrderProposal(tenant.id, "week");
  const initialReport: OrderProposalReportWithText | null = initial.ok
    ? {
        ...initial.data,
        groups: initial.data.groups.map((group) => ({
          ...group,
          messageText: orderProposalsService.buildOrderProposalText({
            clubName: tenant.name,
            group,
            horizon: "week",
          }),
        })),
      }
    : null;

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Magazzino</h1>
      <MagazzinoTabsNav clubSlug={clubSlug} />
      <div className={styles.clubTabContent}>
        <OrdiniFornitoriClient clubSlug={clubSlug} initialReport={initialReport} />
      </div>
    </main>
  );
}
