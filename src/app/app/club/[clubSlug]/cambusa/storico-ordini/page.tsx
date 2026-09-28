import Link from "next/link";
import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import * as eventOrdersService from "@/services/event-orders.service";
import { formatEventOrderUiOriginForDisplay, isEventOrderSourceUi } from "@/lib/orders/order-source";
import {
  StoricoOrdiniClient,
  type StoricoEventOption,
  type StoricoOrderRow,
} from "./StoricoOrdiniClient";

function OrdiniTabsNav({ clubSlug, active }: { clubSlug: string; active: "serata" | "storico" }) {
  return (
    <nav className={styles.clubTabs} aria-label="Sezioni Ordini">
      <Link
        href={`/app/club/${clubSlug}/cambusa/ordini-serata`}
        className={`${styles.clubTab} ${active === "serata" ? styles.clubTabActive : ""}`}
        aria-current={active === "serata" ? "page" : undefined}
      >
        Ordini serata
      </Link>
      <Link
        href={`/app/club/${clubSlug}/cambusa/storico-ordini`}
        className={`${styles.clubTab} ${active === "storico" ? styles.clubTabActive : ""}`}
        aria-current={active === "storico" ? "page" : undefined}
      >
        Storico ordini
      </Link>
    </nav>
  );
}

type Props = {
  params: Promise<{ clubSlug: string }>;
  searchParams: Promise<{ serata?: string }>;
};

/**
 * Storico ordini (spec §10.2): le serate chiuse restano consultabili con i loro
 * ordini, read-only, raggruppati per serata. Lo snapshot conserva lo status
 * effettivo alla chiusura (anche BOZZA non inviata, per ordini TABLE).
 */
export default async function CambusaStoricoOrdiniPage({ params, searchParams }: Props) {
  const { clubSlug } = await params;
  const { serata } = await searchParams;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  // listByTenantId è già ordinata per dateStart desc: la più recente prima.
  const allEvents = await eventsRepo.listByTenantId(tenant.id);
  const closedEvents = allEvents.filter((e) => e.status === "closed");

  const eventOptions: StoricoEventOption[] = closedEvents.map((e) => ({
    id: e.id,
    name: e.name,
    dateLabel: new Date(e.dateStart).toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Europe/Rome",
    }),
  }));

  const selectedEvent =
    closedEvents.find((e) => e.id === serata) ?? closedEvents[0] ?? null;

  let orders: StoricoOrderRow[] = [];
  if (selectedEvent) {
    const ordersRaw = await eventOrdersService.listOrdersForEvent(tenant.id, selectedEvent.id);
    orders = ordersRaw
      // Difesa per dati storici pre-cleanup: le bozze walk-in sono volatili e
      // dalla chiusura serata vengono eliminate; quelle rimaste da serate chiuse
      // prima di quella logica non vanno mostrate (spec amendment 2026-05-18 W2).
      .filter((o) => !(o.orderType === "WALKIN" && o.status === "BOZZA"))
      .map((o) => ({
        id: o.id,
        status: o.status,
        tableCode: o.orderType === "WALKIN" ? "Walk-in" : (o.venueTableCode ?? "—"),
        guestLabel: o.reservationGuestName,
        uiOriginLabel: isEventOrderSourceUi(o.sourceUi)
          ? formatEventOrderUiOriginForDisplay(o.sourceUi)
          : o.sourceUi,
        creatorDisplayName: o.creatorDisplayName.trim() || "—",
        createdAt: o.createdAt,
        totalCents: o.totalCents,
        cancelledReason: o.cancelledReason,
      }));
  }

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Ordini</h1>
      <OrdiniTabsNav clubSlug={clubSlug} active="storico" />
      <div className={styles.clubTabContent}>
        <StoricoOrdiniClient
          clubSlug={clubSlug}
          events={eventOptions}
          selectedEventId={selectedEvent?.id ?? null}
          orders={orders}
        />
      </div>
    </main>
  );
}
