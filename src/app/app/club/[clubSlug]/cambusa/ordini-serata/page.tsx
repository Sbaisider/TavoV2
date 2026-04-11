import { notFound } from "next/navigation";
import styles from "../../../club.module.css";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as reservationsService from "@/services/reservations.service";
import { getActiveEventForTenant } from "@/lib/active-event";
import { formatEventOrderUiOriginForDisplay, isEventOrderSourceUi } from "@/lib/orders/order-source";
import * as eventOrdersService from "@/services/event-orders.service";
import { OrdiniSerataReservations, type OrdiniSerataReservationRow } from "./OrdiniSerataReservations";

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
        <h1 className={styles.pageTitle}>Ordini serata</h1>
        <p className={styles.pageDesc}>
          Non c&apos;è una serata aperta. Apri una serata da <strong>Serate</strong> per gestire prenotazioni e ordini
          nella stessa serata.
        </p>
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
    tableCode: o.venueTableCode,
    guestLabel: o.reservationGuestName,
    createdAt: o.createdAt,
  }));

  const eventLabel = openEvent.name?.trim() || openEvent.id;

  return (
    <main className={styles.main}>
      <h1 className={styles.pageTitle}>Ordini serata</h1>
      <p className={styles.pageDesc}>
        Vista operativa unica della serata <strong>aperta</strong>: tutti gli ordini confluiscono qui. Origine UI e
        creatore sono metadati distinti, entrambi impostati dal sistema. Ogni ordine resta legato a una{" "}
        <strong>prenotazione</strong>.
      </p>
      <OrdiniSerataReservations
        clubSlug={clubSlug}
        eventId={openEvent.id}
        eventLabel={eventLabel}
        orders={orders}
        reservations={reservations}
        serataIsOpen
      />
    </main>
  );
}
