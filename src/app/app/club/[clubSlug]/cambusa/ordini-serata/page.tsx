import Link from "next/link";
import { notFound } from "next/navigation";
import styles from "@/modules/club/ui/club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as reservationsService from "@/services/reservations.service";
import { getActiveEventForTenant } from "@/lib/active-event";
import { formatEventOrderUiOriginForDisplay, isEventOrderSourceUi } from "@/lib/orders/order-source";
import * as eventOrdersService from "@/services/event-orders.service";
import { OrdiniSerataReservations, type OrdiniSerataReservationRow } from "./OrdiniSerataReservations";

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

type Props = { params: Promise<{ clubSlug: string }> };

export default async function CambusaOrdiniSerataPage({ params }: Props) {
  const { clubSlug } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();
  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const openEvent = await getActiveEventForTenant(tenant.id);

  if (!openEvent) {
    return (
      <main className={styles.main}>
        <h1 className={styles.pageTitle}>Ordini</h1>
        <OrdiniTabsNav clubSlug={clubSlug} active="serata" />
        <div className={styles.clubTabContent}>
          <p className={styles.pageDesc}>
            Non c&apos;è una serata aperta. Apri una serata da <strong>Serate</strong> per gestire prenotazioni e ordini
            nella stessa serata.
          </p>
          <p className={styles.pageDesc}>
            Cerchi le bolle dei fornitori? Le trovi in{" "}
            <Link href={`/app/club/${clubSlug}/magazzino/stock`}>
              <strong>Magazzino → Bolle e carichi</strong>
            </Link>
            .
          </p>
        </div>
      </main>
    );
  }

  const listRes = await reservationsService.listReservations(tenant.id, openEvent.id);
  const raw = listRes.ok ? listRes.reservations : [];
  const tables = await venueTablesRepo.listByTenantId(tenant.id);
  const codeByVenueId = new Map(tables.map((t) => [t.id, t.code]));

  const reservations: OrdiniSerataReservationRow[] = raw.map((r) => ({
    id: r.id,
    eventId: r.eventId,
    venueTableId: r.venueTableId,
    guestName: r.guestName,
    pax: r.pax,
    status: r.status,
    operationalMatter: r.operationalMatter,
    tableCode: codeByVenueId.get(r.venueTableId) ?? r.venueTableId,
  }));

  const ordersRaw = await eventOrdersService.listOrdersForEvent(tenant.id, openEvent.id);
  const orders = ordersRaw.map((o) => ({
    id: o.id,
    status: o.status,
    uiOriginLabel: isEventOrderSourceUi(o.sourceUi)
      ? formatEventOrderUiOriginForDisplay(o.sourceUi)
      : o.sourceUi,
    creatorDisplayName: o.creatorDisplayName.trim() || "—",
    // Walk-in (orderType='WALKIN'): niente reservation → niente tavolo. La UI mostra "Walk-in".
    tableCode: o.orderType === "WALKIN" ? "Walk-in" : (o.venueTableCode ?? "—"),
    guestLabel: o.reservationGuestName,
    createdAt: o.createdAt,
  }));

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Ordini</h1>
      <OrdiniTabsNav clubSlug={clubSlug} active="serata" />
      <div className={styles.clubTabContent}>
        <OrdiniSerataReservations
          clubSlug={clubSlug}
          eventId={openEvent.id}
          eventLocationId={openEvent.locationId}
          orders={orders}
          reservations={reservations}
          serataIsOpen
        />
      </div>
    </main>
  );
}
