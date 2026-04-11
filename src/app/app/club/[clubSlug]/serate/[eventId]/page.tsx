import { notFound } from "next/navigation";
import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { requireMembership } from "@/lib/rbac";
import {
  SERATA_OPERATIONAL_ROLES,
  RESERVATION_CREATE_ROLES,
  LIVE_TABLE_EDIT_ROLES,
} from "@/lib/session";
import * as tenantsRepo from "@/repos/tenants.repo";
import * as eventsRepo from "@/repos/events.repo";
import * as formatsRepo from "@/repos/formats.repo";
import * as reservationsService from "@/services/reservations.service";
import * as venueTablesRepo from "@/repos/venue-tables.repo";
import * as floorplansRepo from "@/repos/floorplans.repo";
import * as floorplanObjectsRepo from "@/repos/floorplan-objects.repo";
import * as liveTableService from "@/services/live-table.service";
import * as locationZonesRepo from "@/repos/location-zones.repo";
import {
  canUseFloorplanFeaturesForLocation,
  getFloorplanCapabilityForTenant,
  isActiveFloorplanCanvasReadyForSerata,
} from "@/services/floorplan-capabilities.service";
import { db } from "@/db";
import { locations } from "@/db/schema";
import { eq } from "drizzle-orm";
import { EventDetailClient } from "./EventDetailClient";
import { EventTavoliSection } from "./EventTavoliSection";
import { SerataLiveMap } from "./SerataLiveMap";
import { SerataTavoliPiantinaLayout } from "./SerataTavoliPiantinaLayout";
import { FloorplanCapabilityBanner } from "../../tavoli/FloorplanCapabilityBanner";
import type { LiveMapReservation } from "@/components/floor-plan/liveReservationOverlays";
import type { UnifiedVenueReservationPayload } from "@/components/floor-plan/UnifiedVenueTableModal";
import type { TableReservationWithIntegrity } from "@/services/reservations.service";
import styles from "../../../club.module.css";

type Props = { params: Promise<{ clubSlug: string; eventId: string }> };

function reservationToModalPayload(r: TableReservationWithIntegrity): UnifiedVenueReservationPayload {
  return {
    id: r.id,
    venueTableId: r.venueTableId,
    guestName: r.guestName ?? null,
    pax: r.pax,
    notes: r.notes ?? null,
    prName: r.prName ?? null,
    zone: r.zone ?? null,
    paxPaymentJson: r.paxPaymentJson ?? null,
    paxPricesJson: r.paxPricesJson ?? null,
    paxPaidJson: r.paxPaidJson ?? null,
    status: r.status,
    integrityState: r.integrityState,
    integrityIssues: r.integrityIssues,
    operationalMatter: r.operationalMatter,
    updatedAt: r.updatedAt,
  };
}

export default async function SerateDetailPage({ params }: Props) {
  const { clubSlug, eventId } = await params;
  const session = await requireSession();
  const tenant = await tenantsRepo.findBySlug(clubSlug);
  if (!tenant) notFound();

  const ctx = await requireMembership(tenant.id, session);
  if (!ctx) notFound();

  const event = await eventsRepo.getById(eventId);
  if (!event || event.tenantId !== tenant.id) notFound();

  const [format, locationRow] = await Promise.all([
    event.formatId ? formatsRepo.getById(event.formatId) : null,
    event.locationId
      ? db.query.locations.findFirst({
          where: eq(locations.id, event.locationId),
          columns: { name: true },
        })
      : null,
  ]);

  const locationName = locationRow?.name ?? null;

  const listRes = await reservationsService.listReservations(tenant.id, event.id);
  const reservations = listRes.ok ? listRes.reservations : [];
  const reservationsIntegritySummary = listRes.ok ? listRes.integritySummary : null;
  const initialVenueReservations: LiveMapReservation[] = reservations.map((r) => ({
    id: r.id,
    venueTableId: r.venueTableId,
    guestName: r.guestName ?? null,
    pax: r.pax,
    status: r.status,
    operationalMatter: r.operationalMatter,
  }));
  const allVenueTables = await venueTablesRepo.listByTenantId(tenant.id);
  const tables = allVenueTables.filter((t) => t.tableKind !== "live_event");

  const eventLocationId = (event.locationId || "").trim() || null;
  const locationZoneRows = eventLocationId ? await locationZonesRepo.listByLocationId(eventLocationId) : [];
  const locationZoneNames = locationZoneRows.map((z) => z.name);
  const serataZoneConfigHint = eventLocationId
    ? null
    : "Associa una sede alla serata per configurare le zone in Sedi e selezionarle nelle prenotazioni.";
  const capability = await getFloorplanCapabilityForTenant(tenant.id);
  let floorplan: Awaited<ReturnType<typeof floorplansRepo.listByLocationId>>[number] | null = null;
  let floorplanObjects: Awaited<ReturnType<typeof floorplanObjectsRepo.listByFloorplanId>> = [];
  let floorplanTables: Awaited<ReturnType<typeof venueTablesRepo.listByFloorplanId>> = [];
  let hasFloorplanForLocation = false;

  if (eventLocationId) {
    hasFloorplanForLocation = await canUseFloorplanFeaturesForLocation(tenant.id, eventLocationId);
    const floorplans = await floorplansRepo.listByLocationId(eventLocationId);
    const fp = floorplans.find((f) => f.tenantId === tenant.id && f.isActive) ?? null;
    floorplan = fp;
    if (fp) {
      floorplanObjects = await floorplanObjectsRepo.listByFloorplanId(fp.id);
      floorplanTables = await venueTablesRepo.listByFloorplanId(fp.id);
    }
  }

  /** Stessa logica delle prenotazioni: tavoli della sede dell'evento + tavoli «senza sede» (location null), senza oggetto piantina. */
  const unplacedVenueTables = tables.filter((t) => {
    if (t.tableKind === "live_event") return false;
    if (t.floorplanObjectId != null) return false;
    if (!eventLocationId) return t.locationId == null;
    return t.locationId == null || t.locationId === eventLocationId;
  });

  const liveEventVenueTables = allVenueTables.filter(
    (t) => t.tableKind === "live_event" && t.createdForEventId === event.id
  );

  const liveResult = await liveTableService.getLiveStateForEvent(tenant.id, event.id);
  const initialLiveRows = liveResult?.ok ? liveResult.liveRows : [];

  const canManage = SERATA_OPERATIONAL_ROLES.includes(ctx.membership.role as (typeof SERATA_OPERATIONAL_ROLES)[number]);
  const canManageTavoli = RESERVATION_CREATE_ROLES.includes(ctx.membership.role as (typeof RESERVATION_CREATE_ROLES)[number]);
  const canEditLive = LIVE_TABLE_EDIT_ROLES.includes(
    ctx.membership.role as (typeof LIVE_TABLE_EDIT_ROLES)[number]
  );

  const eventIsClosed = event.status === "closed";
  const serataIsOpen = event.status === "open";
  const canMutateSerata = !eventIsClosed;
  const canManageReservationsUi = canManageTavoli && canMutateSerata;
  const canEditLiveUi = canEditLive && canMutateSerata;

  /** Piantina/mappa: solo con sede + piantina attiva che abbia davvero layout su canvas (non solo record vuoto). */
  const serataFloorplanCanvasReady = isActiveFloorplanCanvasReadyForSerata({
    floorplan,
    floorplanObjects,
    floorplanTables,
  });
  const showSerataPiantinaColumn = !eventLocationId || serataFloorplanCanvasReady;

  return (
    <>
      <p style={{ marginBottom: "var(--space-4)" }}>
        <Link href={`/app/club/${clubSlug}/serate`} className="nav-link" style={{ fontSize: 14 }}>
          ← Torna alle Serate
        </Link>
      </p>
      <EventDetailClient
        event={event}
        format={format ? { id: format.id, name: format.name, description: format.description } : null}
        locationName={locationName}
        clubSlug={clubSlug}
        canManage={canManage}
      />
      {eventLocationId && !hasFloorplanForLocation && (
        <FloorplanCapabilityBanner state={capability.state} clubSlug={clubSlug} />
      )}
      {eventLocationId && !floorplan && (
        <p className={styles.pageDesc} style={{ marginTop: "var(--space-2)", marginBottom: 0 }}>
          Nessuna piantina attiva per la sede di questa serata: qui sotto trovi solo l&apos;elenco tavoli e
          prenotazioni. Quando attivi una piantina per la sede, la mappa comparirà accanto e resterà allineata a
          questo elenco.
        </p>
      )}
      {eventLocationId && floorplan && !serataFloorplanCanvasReady && (
        <p className={styles.pageDesc} style={{ marginTop: "var(--space-2)", marginBottom: 0 }}>
          C&apos;è una piantina attiva per questa sede ma non è ancora configurata sulla mappa (nessuno sfondo, oggetti
          o tavoli posizionati). Completa il layout dalla sezione <strong>Piantine</strong>: qui comparirà la vista
          piantina allineata all&apos;elenco tavoli.
        </p>
      )}
      {showSerataPiantinaColumn ? (
        <SerataTavoliPiantinaLayout
          eventId={event.id}
          mapSection={
            <SerataLiveMap
              clubSlug={clubSlug}
              eventId={event.id}
              eventLocationId={eventLocationId}
              floorplan={
                serataFloorplanCanvasReady && floorplan
                  ? { id: floorplan.id, width: floorplan.width, height: floorplan.height }
                  : null
              }
              floorplanObjects={floorplanObjects}
              floorplanTables={floorplanTables}
              initialLiveRows={initialLiveRows}
              liveEventVenueTables={liveEventVenueTables}
              unplacedVenueTables={unplacedVenueTables}
              canEditLive={canEditLiveUi}
              canManageReservations={canManageReservationsUi}
              initialVenueReservations={initialVenueReservations}
              initialVenueReservationsFull={reservations.map(reservationToModalPayload)}
              locationZoneNames={locationZoneNames}
              zoneConfigHint={serataZoneConfigHint}
              serataIsOpen={serataIsOpen}
            />
          }
          tavoliSectionProps={{
            clubSlug,
            eventId: event.id,
            locationZoneNames,
            zoneConfigHint: serataZoneConfigHint,
            reservationsIntegritySummary,
            initialReservations: reservations,
            tables,
            canManage: canManageReservationsUi,
            serataIsOpen,
          }}
        />
      ) : (
        <div
          className={`${styles.serataMapTavoliLayout} ${styles.serataMapTavoliLayoutTavoliOnly}`}
        >
          <div className={styles.serataMapTavoliColTavoli}>
            <EventTavoliSection
              clubSlug={clubSlug}
              eventId={event.id}
              locationZoneNames={locationZoneNames}
              zoneConfigHint={serataZoneConfigHint}
              groupReservationsByZone
              elencoStackedLayout
              reservationsIntegritySummary={reservationsIntegritySummary}
              initialReservations={reservations}
              tables={tables}
              canManage={canManageReservationsUi}
              serataIsOpen={serataIsOpen}
            />
          </div>
        </div>
      )}
    </>
  );
}
